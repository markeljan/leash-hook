/**
 * Wallet layer: Privy for external wallets (connect-only) when VITE_PRIVY_APP_ID is set, a
 * plain injected wallet otherwise, behind one API. Screens import from here and never from
 * `wagmi` or `@privy-io/*`.
 */
export { clearError, connect, disconnect, retry, switchChain, writeContract } from './actions';
export { hasPrivy, type WalletMode, walletMode } from './env';
export {
  NO_BROWSER_WALLET_MESSAGE,
  USER_REJECTED_MESSAGE,
  type WalletErrorCode,
} from './errors';
export {
  PRIVY_READY_TIMEOUT_MS,
  type WalletState,
  type WalletStatus,
  type WalletUnavailableCode,
} from './store';
export { getWalletState, subscribeWallet, useWallet, type Wallet } from './useWallet';
export { WalletBridge } from './WalletBridge';
