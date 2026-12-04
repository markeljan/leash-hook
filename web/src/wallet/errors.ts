import { decodeContractError } from '../lib/format';

export type WalletErrorCode =
  /** There is no injected wallet to talk to. */
  | 'no-browser-wallet'
  /** The user dismissed the wallet prompt. */
  | 'user-rejected'
  /** Anything else; `message` carries the wallet's own explanation. */
  | 'failed';

export interface WalletError {
  code: WalletErrorCode;
  message: string;
}

/** Legacy wording (HeaderBar wallet banner), kept verbatim. */
export const NO_BROWSER_WALLET_MESSAGE =
  'No browser wallet detected. Read-only telemetry, backtesting, and position inspection work without a wallet.';

/** The design's wording for a dismissed wallet prompt (States: "It did not work, in plain words"). */
export const USER_REJECTED_MESSAGE = 'You cancelled in your wallet.';

export const WALLET_SERVICE_TIMEOUT_MESSAGE =
  'The wallet connector is taking too long to load. You can keep exploring without a wallet, or try again.';

export const WALLET_SERVICE_FAILED_MESSAGE =
  'The wallet connector could not start. You can keep exploring without a wallet, or try again.';

export const WALLET_INSECURE_ORIGIN_MESSAGE =
  'Wallets can only connect on https or on localhost. Open the app there to connect; reading works here.';

export const CONNECT_SYNC_FAILED_MESSAGE =
  'Your wallet answered, but the connection did not complete. Try connecting again.';

export const NOT_CONNECTED_MESSAGE = 'Connect a wallet first.';

function errorChain(err: unknown): unknown[] {
  const chain: unknown[] = [];
  let current: unknown = err;
  while (current && typeof current === 'object' && chain.length < 10) {
    chain.push(current);
    current = (current as { cause?: unknown }).cause;
  }
  return chain;
}

function isProviderNotFound(err: unknown): boolean {
  return errorChain(err).some((link) => {
    const { name, message } = link as { name?: unknown; message?: unknown };
    return (
      name === 'ProviderNotFoundError' ||
      (typeof message === 'string' && message.toLowerCase().includes('provider not found'))
    );
  });
}

function isUserRejection(err: unknown): boolean {
  return errorChain(err).some((link) => {
    const { name, code, message } = link as { name?: unknown; code?: unknown; message?: unknown };
    return (
      name === 'UserRejectedRequestError' ||
      code === 4001 ||
      (typeof message === 'string' && message.toLowerCase().includes('user rejected'))
    );
  });
}

/** Turns whatever a connect or switch-chain call threw into a code plus one plain sentence. */
export function describeWalletError(err: unknown): WalletError {
  if (isProviderNotFound(err)) {
    return { code: 'no-browser-wallet', message: NO_BROWSER_WALLET_MESSAGE };
  }
  if (isUserRejection(err)) {
    return { code: 'user-rejected', message: USER_REJECTED_MESSAGE };
  }
  return { code: 'failed', message: decodeContractError(err) };
}
