/**
 * A scriptable EIP-1193 browser wallet for tests (never imported by app code). It behaves like
 * an injected extension: it remembers whether the site is authorised, switches chain, emits
 * `accountsChanged` / `chainChanged`, and records every request it receives.
 */
export const FAKE_ADDRESS = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';
export const FAKE_TX_HASH = `0x${'ab'.repeat(32)}`;

interface RpcRequest {
  method: string;
  params?: unknown;
}

type Listener = (...args: unknown[]) => void;

export interface FakeWalletOptions {
  chainId: number;
  /** Chains the wallet already knows; switching to another one fails with 4902 first. */
  knownChainIds?: number[];
  /** MetaMask supports wallet_revokePermissions; many wallets do not. */
  supportsRevoke?: boolean;
}

function rpcError(code: number, message: string): Error {
  return Object.assign(new Error(message), { code });
}

export function createFakeWallet(options: FakeWalletOptions) {
  const calls: RpcRequest[] = [];
  const listeners = new Map<string, Set<Listener>>();
  const rejections = new Set<string>();
  const knownChainIds = new Set(options.knownChainIds ?? [1, 130, 1301, 31337]);
  let chainId = options.chainId;
  let authorised = false;

  const emit = (event: string, ...args: unknown[]) => {
    for (const listener of listeners.get(event) ?? []) listener(...args);
  };
  const hex = (value: number) => `0x${value.toString(16)}`;

  const provider = {
    isMetaMask: true,
    async request({ method, params }: RpcRequest): Promise<unknown> {
      calls.push({ method, params });
      if (rejections.delete(method)) throw rpcError(4001, 'User rejected the request.');
      switch (method) {
        case 'eth_accounts':
          return authorised ? [FAKE_ADDRESS] : [];
        case 'eth_requestAccounts':
        case 'wallet_requestPermissions':
          authorised = true;
          queueMicrotask(() => emit('accountsChanged', [FAKE_ADDRESS]));
          return method === 'eth_requestAccounts'
            ? [FAKE_ADDRESS]
            : [{ parentCapability: 'eth_accounts' }];
        case 'eth_chainId':
          return hex(chainId);
        case 'wallet_switchEthereumChain': {
          const target = Number((params as [{ chainId: string }])[0].chainId);
          if (!knownChainIds.has(target)) throw rpcError(4902, 'Unrecognized chain ID.');
          chainId = target;
          queueMicrotask(() => emit('chainChanged', hex(chainId)));
          return null;
        }
        case 'wallet_addEthereumChain': {
          const target = Number((params as [{ chainId: string }])[0].chainId);
          knownChainIds.add(target);
          chainId = target;
          queueMicrotask(() => emit('chainChanged', hex(chainId)));
          return null;
        }
        case 'wallet_revokePermissions':
          if (!options.supportsRevoke) throw rpcError(-32601, 'Method not found.');
          authorised = false;
          queueMicrotask(() => emit('accountsChanged', []));
          return null;
        case 'eth_sendTransaction':
          return FAKE_TX_HASH;
        default:
          throw rpcError(4200, `fake wallet: unsupported method ${method}`);
      }
    },
    on(event: string, listener: Listener) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)?.add(listener);
      return provider;
    },
    removeListener(event: string, listener: Listener) {
      listeners.get(event)?.delete(listener);
      return provider;
    },
  };

  return {
    provider,
    calls,
    methods: () => calls.map((call) => call.method),
    /** The first parameter of the last request with this method. */
    lastParams: (method: string) =>
      (calls.findLast((call) => call.method === method)?.params as unknown[] | undefined)?.[0],
    clearCalls: () => {
      calls.length = 0;
    },
    /** The next request with this method is refused as if the user dismissed the prompt. */
    rejectNext: (method: string) => rejections.add(method),
    /** The user changes network inside the wallet. */
    userSwitchesChain: (next: number) => {
      chainId = next;
      emit('chainChanged', hex(chainId));
    },
    isAuthorised: () => authorised,
  };
}

export type FakeWallet = ReturnType<typeof createFakeWallet>;
