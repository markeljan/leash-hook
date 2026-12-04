import { act, cleanup, render, screen } from '@testing-library/react';
import { parseAbi } from 'viem';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { decodeContractError } from '../lib/format';
import { NO_BROWSER_WALLET_MESSAGE, USER_REJECTED_MESSAGE } from './errors';
import {
  createFakeWallet,
  FAKE_ADDRESS,
  FAKE_TX_HASH,
  type FakeWallet,
} from './testing/fakeWallet';

/**
 * Fallback (injected) mode end to end: the real wagmi config, the real store, the real actions
 * and the real <WalletBridge />, against a scripted EIP-1193 wallet on `window.ethereum`.
 * `loadPage()` re-evaluates the app modules, which is what a browser reload does: a new wagmi
 * config that reads the same localStorage.
 */

const erc20Abi = parseAbi(['function approve(address spender, uint256 amount) returns (bool)']);
const TOKEN = '0x0000000000000000000000000000000000000001';
const SPENDER = '0x0000000000000000000000000000000000000002';
const ONE = 1n;

type WalletModule = typeof import('./index');

function installWallet(wallet: FakeWallet | undefined) {
  (window as { ethereum?: unknown }).ethereum = wallet?.provider;
}

/** Shows what a screen would read. The hook comes from the freshly loaded module. */
function Probe({ useWallet }: { useWallet: WalletModule['useWallet'] }) {
  const state = useWallet();
  return (
    <p data-testid="wallet">
      {[state.mode, state.status, state.address ?? '-', state.chainId ?? '-'].join(' ')}
    </p>
  );
}

async function loadPage(): Promise<WalletModule> {
  cleanup();
  vi.resetModules();
  const wallet = await import('./index');
  render(
    <>
      <wallet.WalletBridge />
      <Probe useWallet={wallet.useWallet} />
    </>,
  );
  return wallet;
}

const shown = () => screen.getByTestId('wallet').textContent;

async function settled(wallet: WalletModule, status: string) {
  await vi.waitFor(() => expect(wallet.getWalletState().status).toBe(status));
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  installWallet(undefined);
});

describe('fallback mode with no browser wallet', () => {
  test('unavailable with the legacy message; connect() repeats it as an error; retry recovers', async () => {
    const wallet = await loadPage();
    await settled(wallet, 'unavailable');
    expect(wallet.walletMode).toBe('injected');
    expect(wallet.getWalletState()).toMatchObject({
      unavailableCode: 'no-browser-wallet',
      unavailableReason: NO_BROWSER_WALLET_MESSAGE,
      canRetry: true,
      isConnected: false,
    });
    expect(shown()).toBe('injected unavailable - -');

    await act(async () => wallet.connect());
    await vi.waitFor(() => expect(wallet.getWalletState().error).toBe(NO_BROWSER_WALLET_MESSAGE));
    expect(wallet.getWalletState()).toMatchObject({
      status: 'unavailable',
      errorCode: 'no-browser-wallet',
    });

    // The user installs / unlocks a wallet and presses "Try again".
    installWallet(createFakeWallet({ chainId: 1301 }));
    await act(async () => wallet.retry());
    expect(wallet.getWalletState()).toMatchObject({ status: 'disconnected', error: null });
    expect(shown()).toBe('injected disconnected - -');
  });
});

describe('fallback mode with a browser wallet', () => {
  test('connect, wrong chain guard, switch, write, disconnect, and both reload cases', async () => {
    // The wallet starts on Ethereum mainnet, which the app does not support.
    const fake = createFakeWallet({ chainId: 1, supportsRevoke: false });
    installWallet(fake);

    // ---- first visit: nothing is asked of the wallet until the user clicks
    let wallet = await loadPage();
    await settled(wallet, 'disconnected');
    expect(fake.methods()).not.toContain('eth_requestAccounts');
    expect(fake.methods()).not.toContain('wallet_requestPermissions');

    // ---- connect
    await act(async () => wallet.connect());
    await settled(wallet, 'connected');
    expect(wallet.getWalletState()).toMatchObject({
      address: FAKE_ADDRESS,
      chainId: 1,
      connectorName: 'Browser wallet',
      isConnected: true,
      error: null,
    });
    expect(shown()).toBe(`injected connected ${FAKE_ADDRESS} 1`);
    expect(fake.methods()).not.toContain('personal_sign');

    // ---- a write for chain 1301 while the wallet is on chain 1 is refused, nothing is sent
    const approve = {
      abi: erc20Abi,
      address: TOKEN,
      functionName: 'approve',
      args: [SPENDER, ONE],
      chainId: 1301,
    } as const;
    const refused = await wallet.writeContract(approve).catch((err: unknown) => err);
    expect(refused).toMatchObject({ cause: { cause: { name: 'ChainMismatchError' } } });
    // The sentence the old UI showed for this case (legacy-contract-calls A.0.1).
    expect(decodeContractError(refused)).toBe(
      'The current chain of the wallet (id: 1) does not match the target chain for the transaction (id: 1301 – Unichain Sepolia).',
    );
    expect(fake.methods()).not.toContain('eth_sendTransaction');
    expect(fake.methods()).not.toContain('wallet_switchEthereumChain');

    // ---- a dismissed switch resolves false and explains itself
    fake.rejectNext('wallet_switchEthereumChain');
    await expect(wallet.switchChain(1301)).resolves.toBe(false);
    expect(wallet.getWalletState()).toMatchObject({
      chainId: 1,
      isSwitchingChain: false,
      error: USER_REJECTED_MESSAGE,
      errorCode: 'user-rejected',
    });

    // ---- a chain the app does not configure is refused without asking the wallet
    const switchRequests = () =>
      fake.methods().filter((method) => method === 'wallet_switchEthereumChain').length;
    const askedBefore = switchRequests();
    await expect(wallet.switchChain(8453)).resolves.toBe(false);
    expect(switchRequests()).toBe(askedBefore);
    expect(wallet.getWalletState()).toMatchObject({
      chainId: 1,
      isSwitchingChain: false,
      errorCode: 'failed',
    });
    expect(wallet.getWalletState().error).toBeTruthy();

    // ---- switch for real
    await expect(wallet.switchChain(1301)).resolves.toBe(true);
    await vi.waitFor(() => expect(wallet.getWalletState().chainId).toBe(1301));
    expect(fake.lastParams('wallet_switchEthereumChain')).toEqual({ chainId: '0x515' });
    expect(wallet.getWalletState().error).toBeNull();

    // ---- the write reaches the wallet with the right target and calldata
    await expect(wallet.writeContract(approve)).resolves.toBe(FAKE_TX_HASH);
    expect(fake.lastParams('eth_sendTransaction')).toMatchObject({
      from: FAKE_ADDRESS,
      to: TOKEN,
      data: `0x095ea7b3${SPENDER.slice(2).padStart(64, '0')}${'1'.padStart(64, '0')}`,
    });

    // ---- the user changes network inside the wallet: the app only reports it
    act(() => fake.userSwitchesChain(130));
    await vi.waitFor(() => expect(wallet.getWalletState().chainId).toBe(130));

    // ---- reload while connected: restored without a prompt
    fake.clearCalls();
    wallet = await loadPage();
    await settled(wallet, 'connected');
    expect(wallet.getWalletState()).toMatchObject({ address: FAKE_ADDRESS, chainId: 130 });
    expect(fake.methods()).not.toContain('eth_requestAccounts');
    expect(fake.methods()).not.toContain('wallet_requestPermissions');

    // ---- disconnect (this wallet cannot revoke, so it still authorises the site)
    await act(async () => wallet.disconnect());
    expect(wallet.getWalletState()).toMatchObject({ status: 'disconnected', address: undefined });
    expect(fake.isAuthorised()).toBe(true);

    // ---- reload after disconnect: stays disconnected
    fake.clearCalls();
    wallet = await loadPage();
    await settled(wallet, 'disconnected');
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(wallet.getWalletState().status).toBe('disconnected');
    expect(fake.methods()).not.toContain('eth_requestAccounts');

    // ---- and connecting again still works
    await act(async () => wallet.connect());
    await settled(wallet, 'connected');
    expect(wallet.getWalletState().address).toBe(FAKE_ADDRESS);
  });

  test('a dismissed connect goes back to disconnected with the reason', async () => {
    const fake = createFakeWallet({ chainId: 1301 });
    installWallet(fake);
    const wallet = await loadPage();
    await settled(wallet, 'disconnected');

    fake.rejectNext('wallet_requestPermissions');
    await act(async () => wallet.connect());
    await vi.waitFor(() => expect(wallet.getWalletState().error).toBe(USER_REJECTED_MESSAGE));
    expect(wallet.getWalletState()).toMatchObject({
      status: 'disconnected',
      errorCode: 'user-rejected',
    });

    act(() => wallet.clearError());
    expect(wallet.getWalletState().error).toBeNull();
  });

  test('switching to a chain the wallet does not know adds it from the app chain definition', async () => {
    const fake = createFakeWallet({ chainId: 1, knownChainIds: [1] });
    installWallet(fake);
    const wallet = await loadPage();
    await settled(wallet, 'disconnected');
    await act(async () => wallet.connect());
    await settled(wallet, 'connected');

    await expect(wallet.switchChain(1301)).resolves.toBe(true);
    expect(fake.lastParams('wallet_addEthereumChain')).toMatchObject({
      chainId: '0x515',
      chainName: 'Unichain Sepolia',
      nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
    });
    await vi.waitFor(() => expect(wallet.getWalletState().chainId).toBe(1301));
  });

  test('switchChain without a wallet resolves false and says why', async () => {
    installWallet(createFakeWallet({ chainId: 1301 }));
    const wallet = await loadPage();
    await settled(wallet, 'disconnected');
    await expect(wallet.switchChain(1301)).resolves.toBe(false);
    expect(wallet.getWalletState().error).toBe('Connect a wallet first.');
  });
});
