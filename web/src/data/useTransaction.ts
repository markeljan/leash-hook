import { useEffect } from 'react';
import { useStore } from 'zustand';
import { useNetwork } from '../hooks/useNetwork';
import { useWallet } from '../wallet';
import {
  forgetTransactionOutside,
  IDLE_TX,
  type RunTransactionOptions,
  resetTransaction,
  runTransaction,
  type TxResult,
  type TxState,
  txScopeOf,
  txStore,
  watchTransactionChannel,
} from './transactions';

export interface TransactionHandle {
  /**
   * Where the run on this channel is. A finished run that was started on another network or
   * with other contracts reads as idle; a run that is still going is always shown.
   */
  state: TxState;
  /** True while a run is in progress on this channel. Disable the channel's buttons with it. */
  isRunning: boolean;
  /** Start a run on the selected network. Resolves with the outcome; never rejects. */
  run: (options: RunTransactionOptions) => Promise<TxResult>;
  /** Clear a finished run (dismiss its error or success message). */
  reset: () => void;
}

/**
 * The transaction runner for a screen. `channel` groups writes that share one progress and
 * error area and may not overlap: 'deposit', 'faucet', 'swap', 'positions'. The state lives
 * outside React, so it is still there when the user leaves the screen and comes back.
 */
export function useTransaction(channel: string): TransactionHandle {
  const network = useNetwork();
  const stored = useStore(txStore, (state) => state.channels[channel] ?? IDLE_TX);
  const scope = txScopeOf(network.manifest);
  // The channel is busy for as long as its run is, whatever network is selected meanwhile:
  // a second run would be refused, so the buttons must not look free.
  const isRunning = stored.phase === 'running';
  // A finished run of another network or hook is not this screen's to show.
  const state = isRunning || stored.scope === null || stored.scope === scope ? stored : IDLE_TX;

  useEffect(() => watchTransactionChannel(channel, scope), [channel, scope]);

  // The old panels cleared their messages for good when the network or the hook changed. A
  // run that was still going then is forgotten as soon as it ends (its result is a toast).
  const phase = stored.phase;
  useEffect(() => {
    if (phase !== 'running') forgetTransactionOutside(channel, scope);
  }, [channel, scope, phase]);

  return {
    state,
    isRunning,
    run: (options) => runTransaction(channel, network, options),
    reset: () => resetTransaction(channel),
  };
}

/** True while a run is in progress on any channel. */
export function useIsAnyTransactionRunning(): boolean {
  return useStore(txStore, (state) =>
    Object.values(state.channels).some((channel) => channel.phase === 'running'),
  );
}

export interface WalletReadiness {
  /** The connected wallet's address, or undefined. */
  address: `0x${string}` | undefined;
  isConnected: boolean;
  /** The wallet's chain, or undefined when not connected. */
  walletChainId: number | undefined;
  /** Connected, but on another chain than the app. Reading still works; sending does not. */
  wrongNetwork: boolean;
  /** Connected, on the app's chain, and the network has contracts: a write can be sent. */
  canSend: boolean;
}

/** Whether the connected wallet can send on the selected network right now. */
export function useWalletReadiness(): WalletReadiness {
  const { chainId, isReady } = useNetwork();
  const wallet = useWallet();
  const wrongNetwork = wallet.isConnected && wallet.chainId !== chainId;
  return {
    address: wallet.address,
    isConnected: wallet.isConnected,
    walletChainId: wallet.chainId,
    wrongNetwork,
    canSend: wallet.isConnected && !wrongNetwork && isReady,
  };
}
