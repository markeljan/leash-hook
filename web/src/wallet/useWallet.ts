import { useStore } from 'zustand';
import { clearError, connect, disconnect, retry, switchChain, writeContract } from './actions';
import { walletStore } from './runtime';
import type { WalletState } from './store';

/** What `useWallet()` returns: the wallet's state plus the actions. */
export interface Wallet extends WalletState {
  connect: typeof connect;
  disconnect: typeof disconnect;
  switchChain: typeof switchChain;
  writeContract: typeof writeContract;
  retry: typeof retry;
  clearError: typeof clearError;
}

const selectView = (state: { view: WalletState }) => state.view;

/**
 * The only wallet API of the new UI. Works anywhere in the tree with no provider (the state
 * lives in a module-level store that `<WalletBridge />` fills), in both wallet modes.
 * Screens never import wagmi or Privy.
 */
export function useWallet(): Wallet {
  const view = useStore(walletStore.api, selectView);
  return { ...view, connect, disconnect, switchChain, writeContract, retry, clearError };
}

/** The same state outside React (transaction runner, tests). */
export function getWalletState(): WalletState {
  return walletStore.getView();
}

/** Subscribe to state changes outside React. Returns the unsubscribe function. */
export function subscribeWallet(listener: (state: WalletState) => void): () => void {
  let previous = walletStore.getView();
  return walletStore.subscribe(() => {
    const next = walletStore.getView();
    if (next === previous) return;
    previous = next;
    listener(next);
  });
}
