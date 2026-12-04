import type { Address } from 'viem';
import { createStore } from 'zustand/vanilla';
import type { WalletMode } from './env';
import {
  CONNECT_SYNC_FAILED_MESSAGE,
  NO_BROWSER_WALLET_MESSAGE,
  WALLET_SERVICE_FAILED_MESSAGE,
  WALLET_SERVICE_TIMEOUT_MESSAGE,
  type WalletError,
  type WalletErrorCode,
} from './errors';

/**
 * What the UI branches on.
 *
 * - `loading`: the wallet layer is starting, or a previous session is being restored.
 * - `unavailable`: connecting is not possible right now (see `unavailableCode`). Reading still works.
 * - `disconnected`: ready, no wallet connected.
 * - `connecting`: the user asked to connect and has not finished (wallet prompt or Privy picker open).
 * - `connected`: `address` and `chainId` are set.
 */
export type WalletStatus = 'loading' | 'unavailable' | 'disconnected' | 'connecting' | 'connected';

export type WalletUnavailableCode =
  /** Fallback mode: no injected EIP-1193 wallet in this browser. */
  | 'no-browser-wallet'
  /** Privy mode: Privy did not become ready within `PRIVY_READY_TIMEOUT_MS`. Retry is offered. */
  | 'wallet-service-timeout'
  /** Privy mode: Privy's code could not be loaded or crashed while starting. Retry is offered. */
  | 'wallet-service-failed';

/** wagmi's connection state for the one config, reduced to what the app shows. */
export interface ConnectionSnapshot {
  status: 'connected' | 'connecting' | 'reconnecting' | 'disconnected';
  address: Address | undefined;
  /** The WALLET's chain. Can be a chain the app does not support. */
  chainId: number | undefined;
  connectorName: string | undefined;
}

export type BridgePhase = 'idle' | 'starting' | 'ready' | 'timed-out' | 'failed';

/** Everything `useWallet()` returns except the actions. */
export interface WalletState {
  mode: WalletMode;
  status: WalletStatus;
  /** Defined exactly when `status === 'connected'`. */
  address: Address | undefined;
  /** The WALLET's chain while connected (may be a chain the app does not support). */
  chainId: number | undefined;
  /** Display name of the connected wallet, for example "MetaMask" or "Browser wallet". */
  connectorName: string | undefined;
  isConnected: boolean;
  /** True while a `switchChain()` request is waiting for the wallet. */
  isSwitchingChain: boolean;
  /** Last connect / switch failure in plain words. Cleared by `clearError()` and on connect. */
  error: string | null;
  errorCode: WalletErrorCode | null;
  /** Why `status` is 'unavailable', in plain words. Null in every other status. */
  unavailableReason: string | null;
  unavailableCode: WalletUnavailableCode | null;
  /** True when `retry()` can get out of 'unavailable'. */
  canRetry: boolean;
}

/** Raw inputs the bridge and the actions write. `view` is derived from them on every change. */
export interface WalletRawState {
  mode: WalletMode;
  connection: ConnectionSnapshot;
  bridge: BridgePhase;
  /** Plain-words reason for `bridge === 'failed'` (falls back to a generic sentence). */
  bridgeFailure: string | null;
  /** False when trying again cannot help (the page's origin can never run Privy). */
  bridgeRetryable: boolean;
  /** Fallback mode only: an injected wallet was detected. */
  hasBrowserWallet: boolean;
  /** Privy mode only: a previous session is expected to come back, so do not flash "Connect". */
  restoring: boolean;
  /** Privy mode only: Privy's wallet picker is open. */
  modalOpen: boolean;
  /** A user-initiated connect is in flight (wallet prompt, or Privy -> wagmi hand-over). */
  connectPending: boolean;
  switchingTo: number | null;
  error: WalletError | null;
  /** Bumped by `retry()`; the Privy bridge remounts its subtree when it changes. */
  attempt: number;
}

interface WalletStoreState extends WalletRawState {
  view: WalletState;
}

export const PRIVY_READY_TIMEOUT_MS = 8_000;
/** After Privy is ready, how long a session restore may keep the status on 'loading'. */
export const RESTORE_GRACE_MS = 4_000;
/** After Privy reports a connected wallet, how long wagmi may take to pick it up. */
export const CONNECT_SYNC_TIMEOUT_MS = 6_000;

const DISCONNECTED: ConnectionSnapshot = {
  status: 'disconnected',
  address: undefined,
  chainId: undefined,
  connectorName: undefined,
};

function initialRaw(mode: WalletMode): WalletRawState {
  return {
    mode,
    connection: DISCONNECTED,
    bridge: 'idle',
    bridgeFailure: null,
    bridgeRetryable: true,
    hasBrowserWallet: false,
    restoring: false,
    modalOpen: false,
    connectPending: false,
    switchingTo: null,
    error: null,
    attempt: 0,
  };
}

/** wagmi keeps the persisted address while it re-checks the wallet on reload; so did the old UI. */
function hasLiveAddress(connection: ConnectionSnapshot): boolean {
  return (
    Boolean(connection.address) &&
    (connection.status === 'connected' || connection.status === 'reconnecting')
  );
}

export function deriveStatus(raw: WalletRawState): WalletStatus {
  const { connection } = raw;
  if (hasLiveAddress(connection)) return 'connected';
  if (raw.bridge === 'idle' || raw.bridge === 'starting') return 'loading';
  if (raw.bridge === 'timed-out' || raw.bridge === 'failed') return 'unavailable';
  if (raw.connectPending || raw.modalOpen) return 'connecting';
  // A wagmi 'connecting' / 'reconnecting' that the user did not start is a silent restore.
  if (connection.status !== 'disconnected' || raw.restoring) return 'loading';
  if (raw.mode === 'injected' && !raw.hasBrowserWallet) return 'unavailable';
  return 'disconnected';
}

function deriveUnavailable(
  raw: WalletRawState,
): { code: WalletUnavailableCode; reason: string } | null {
  if (raw.bridge === 'timed-out') {
    return { code: 'wallet-service-timeout', reason: WALLET_SERVICE_TIMEOUT_MESSAGE };
  }
  if (raw.bridge === 'failed') {
    return {
      code: 'wallet-service-failed',
      reason: raw.bridgeFailure ?? WALLET_SERVICE_FAILED_MESSAGE,
    };
  }
  return { code: 'no-browser-wallet', reason: NO_BROWSER_WALLET_MESSAGE };
}

export function deriveView(raw: WalletRawState): WalletState {
  const status = deriveStatus(raw);
  const isConnected = status === 'connected';
  const unavailable = status === 'unavailable' ? deriveUnavailable(raw) : null;
  return {
    mode: raw.mode,
    status,
    address: isConnected ? raw.connection.address : undefined,
    chainId: isConnected ? raw.connection.chainId : undefined,
    connectorName: isConnected ? raw.connection.connectorName : undefined,
    isConnected,
    isSwitchingChain: raw.switchingTo !== null,
    error: raw.error?.message ?? null,
    errorCode: raw.error?.code ?? null,
    unavailableReason: unavailable?.reason ?? null,
    unavailableCode: unavailable?.code ?? null,
    canRetry: unavailable !== null && raw.bridgeRetryable,
  };
}

function sameView(a: WalletState, b: WalletState): boolean {
  const keys = Object.keys(a) as (keyof WalletState)[];
  return keys.every((key) => a[key] === b[key]);
}

function sameConnection(a: ConnectionSnapshot, b: ConnectionSnapshot): boolean {
  return (
    a.status === b.status &&
    a.address === b.address &&
    a.chainId === b.chainId &&
    a.connectorName === b.connectorName
  );
}

export interface WalletStoreOptions {
  readyTimeoutMs?: number;
  restoreGraceMs?: number;
  connectSyncTimeoutMs?: number;
}

/**
 * The wallet store. The bridge reports what it sees (`bridge*`, `setConnection`, ...), the
 * actions report what they do (`connect*`, `switch*`), and `getView()` is what the UI reads.
 * No React and no wagmi in here, so every transition is unit-tested with fake timers.
 */
export function createWalletStore(mode: WalletMode, options: WalletStoreOptions = {}) {
  const readyTimeoutMs = options.readyTimeoutMs ?? PRIVY_READY_TIMEOUT_MS;
  const restoreGraceMs = options.restoreGraceMs ?? RESTORE_GRACE_MS;
  const connectSyncTimeoutMs = options.connectSyncTimeoutMs ?? CONNECT_SYNC_TIMEOUT_MS;

  const raw0 = initialRaw(mode);
  const api = createStore<WalletStoreState>(() => ({ ...raw0, view: deriveView(raw0) }));

  let readyTimer: ReturnType<typeof setTimeout> | undefined;
  let restoreTimer: ReturnType<typeof setTimeout> | undefined;
  let syncTimer: ReturnType<typeof setTimeout> | undefined;

  function commit(patch: Partial<WalletRawState>): void {
    const { view: previousView, ...previousRaw } = api.getState();
    const nextRaw: WalletRawState = { ...previousRaw, ...patch };
    const nextView = deriveView(nextRaw);
    api.setState({ ...nextRaw, view: sameView(previousView, nextView) ? previousView : nextView });
  }

  function stopReadyTimer(): void {
    clearTimeout(readyTimer);
    readyTimer = undefined;
  }

  function stopRestoreTimer(): void {
    clearTimeout(restoreTimer);
    restoreTimer = undefined;
  }

  function stopSyncTimer(): void {
    clearTimeout(syncTimer);
    syncTimer = undefined;
  }

  function startRestoreTimer(): void {
    stopRestoreTimer();
    restoreTimer = setTimeout(() => {
      restoreTimer = undefined;
      commit({ restoring: false });
    }, restoreGraceMs);
  }

  const store = {
    /** The underlying zustand store (for `useStore`). */
    api,
    getState: (): WalletRawState => api.getState(),
    getView: (): WalletState => api.getState().view,
    subscribe: (listener: () => void): (() => void) => api.subscribe(listener),

    // ---- reported by the bridge -------------------------------------------------------------

    /** Privy mode: the bridge mounted (or is retrying) and Privy is not ready yet. */
    bridgeStarting(): void {
      stopReadyTimer();
      commit({ bridge: 'starting', bridgeFailure: null, bridgeRetryable: true });
      readyTimer = setTimeout(() => {
        readyTimer = undefined;
        if (api.getState().bridge === 'starting') commit({ bridge: 'timed-out' });
      }, readyTimeoutMs);
    },

    /** The wallet layer can take a connect request now. Also recovers from a late timeout. */
    bridgeReady(): void {
      stopReadyTimer();
      if (api.getState().bridge === 'ready') return;
      commit({ bridge: 'ready', bridgeFailure: null });
      if (api.getState().restoring) startRestoreTimer();
    },

    /** Privy's code could not be loaded, or it crashed. `reason` is shown to the user. */
    bridgeFailed(reason?: string, options: { retryable?: boolean } = {}): void {
      stopReadyTimer();
      stopRestoreTimer();
      commit({
        bridge: 'failed',
        bridgeFailure: reason ?? null,
        bridgeRetryable: options.retryable ?? true,
        restoring: false,
        modalOpen: false,
      });
    },

    /** The bridge unmounted. */
    bridgeStopped(): void {
      stopReadyTimer();
      stopRestoreTimer();
      stopSyncTimer();
      commit({ bridge: 'idle', restoring: false, modalOpen: false, connectPending: false });
    },

    /** Privy mode: storage says a previous session should come back without a prompt. */
    expectRestore(): void {
      const state = api.getState();
      if (state.connection.status === 'connected') return;
      commit({ restoring: true });
      if (state.bridge === 'ready') startRestoreTimer();
    },

    /** Privy mode: the restore attempt is over (the connection, if any, is already mirrored). */
    restoreSettled(): void {
      stopRestoreTimer();
      if (api.getState().restoring) commit({ restoring: false });
    },

    setConnection(next: ConnectionSnapshot): void {
      const state = api.getState();
      if (sameConnection(state.connection, next)) return;
      if (next.status === 'connected') {
        stopRestoreTimer();
        stopSyncTimer();
        commit({ connection: next, restoring: false, connectPending: false, error: null });
        return;
      }
      commit({ connection: next });
    },

    /** Fallback mode: whether an injected wallet is present. */
    setBrowserWallet(present: boolean): void {
      if (api.getState().hasBrowserWallet !== present) commit({ hasBrowserWallet: present });
    },

    /** Privy mode: Privy's picker opened or closed. */
    setModalOpen(open: boolean): void {
      if (api.getState().modalOpen !== open) commit({ modalOpen: open });
    },

    // ---- reported by the actions ------------------------------------------------------------

    connectStarted(): void {
      stopSyncTimer();
      commit({ connectPending: true, error: null });
    },

    /**
     * Privy mode: Privy has a connected wallet and wagmi is about to pick it up. Stays on
     * 'connecting' until wagmi reports the connection, or gives up after the sync timeout.
     */
    connectHandOver(): void {
      stopSyncTimer();
      if (api.getState().connection.status === 'connected') return;
      commit({ connectPending: true, error: null });
      syncTimer = setTimeout(() => {
        syncTimer = undefined;
        if (!api.getState().connectPending) return;
        commit({
          connectPending: false,
          error: { code: 'failed', message: CONNECT_SYNC_FAILED_MESSAGE },
        });
      }, connectSyncTimeoutMs);
    },

    connectSettled(error: WalletError | null = null): void {
      stopSyncTimer();
      commit({ connectPending: false, error: error ?? api.getState().error });
    },

    switchStarted(chainId: number): void {
      commit({ switchingTo: chainId, error: null });
    },

    switchSettled(error: WalletError | null = null): void {
      commit({ switchingTo: null, error: error ?? api.getState().error });
    },

    setError(error: WalletError): void {
      commit({ error });
    },

    clearError(): void {
      if (api.getState().error) commit({ error: null });
    },

    /**
     * Leave 'unavailable'. Privy mode: restart Privy's start-up (the bridge remounts its subtree
     * when `attempt` changes) and the ready timeout. Fallback mode: the caller re-detects the
     * wallet. Does nothing in any other status.
     */
    retry(): void {
      const state = api.getState();
      if (!state.view.canRetry) return;
      commit({ attempt: state.attempt + 1, error: null });
      if (state.mode === 'privy') store.bridgeStarting();
    },
  };

  return store;
}

export type WalletStore = ReturnType<typeof createWalletStore>;
