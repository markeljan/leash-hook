import { getConnection, reconnect, watchConnection, watchConnectors } from 'wagmi/actions';
import { wagmiConfig } from '../lib/wagmi';
import { walletMode } from './env';
import { WALLET_INSECURE_ORIGIN_MESSAGE } from './errors';
import { type ConnectionSnapshot, createWalletStore } from './store';

/**
 * Plain module code shared by the two bridges and the actions: the store singleton, the
 * wagmi -> store mirror, and the start-up / restore sequences. Nothing in here imports Privy,
 * so it is safe in the first chunk.
 */
export const walletStore = createWalletStore(walletMode);

// ---- wagmi -> store ---------------------------------------------------------------------------

/** wagmi's generic `injected()` connector calls itself "Injected". */
function displayName(name: string | undefined): string | undefined {
  return name === 'Injected' ? 'Browser wallet' : name;
}

function readConnection(): ConnectionSnapshot {
  const connection = getConnection(wagmiConfig);
  return {
    status: connection.status,
    address: connection.address,
    chainId: connection.chainId,
    connectorName: displayName(connection.connector?.name),
  };
}

/** Copies wagmi's connection state into the store now and on every change. */
function mirrorConnection(): () => void {
  const push = () => walletStore.setConnection(readConnection());
  push();
  return watchConnection(wagmiConfig, { onChange: push });
}

// ---- wagmi's own storage (`wagmi.recentConnectorId`, `wagmi.<connectorId>.disconnected`) ------

interface LooseStorage {
  getItem(key: string): unknown;
  setItem(key: string, value: unknown): unknown;
  removeItem(key: string): unknown;
}

function wagmiStorage(): LooseStorage | null {
  return wagmiConfig.storage as LooseStorage | null;
}

/** The connector to bring back on reload, or null when there is none or the user disconnected. */
async function connectorToRestore(): Promise<string | null> {
  const storage = wagmiStorage();
  if (!storage) return null;
  try {
    const recent = await storage.getItem('recentConnectorId');
    if (typeof recent !== 'string' || !recent) return null;
    return (await storage.getItem(`${recent}.disconnected`)) ? null : recent;
  } catch {
    return null;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---- fallback mode: plain injected wallet ------------------------------------------------------

export function hasBrowserWallet(): boolean {
  if (typeof window === 'undefined') return false;
  if ((window as { ethereum?: unknown }).ethereum) return true;
  // EIP-6963 wallets that announce themselves without setting window.ethereum.
  return wagmiConfig.connectors.some((connector) => connector.id !== 'injected');
}

export function detectBrowserWallet(): void {
  walletStore.setBrowserWallet(hasBrowserWallet());
}

/** Mounted by `<WalletBridge />` in fallback mode. Returns the clean-up. */
export function startInjectedBridge(): () => void {
  const stopMirror = mirrorConnection();
  const stopConnectors = watchConnectors(wagmiConfig, { onChange: detectBrowserWallet });
  // Some wallets (mobile in-app browsers) inject after load and announce it with this event.
  window.addEventListener('ethereum#initialized', detectBrowserWallet);
  detectBrowserWallet();
  // Same as wagmi's own provider did for the old UI: bring a previous session back silently.
  // reconnect() flips wagmi's status synchronously, so there is no "disconnected" flash.
  void reconnect(wagmiConfig).catch(() => undefined);
  walletStore.bridgeReady();
  return () => {
    stopMirror();
    stopConnectors();
    window.removeEventListener('ethereum#initialized', detectBrowserWallet);
    walletStore.bridgeStopped();
  };
}

// ---- Privy mode: the half that lives in the first chunk ---------------------------------------

/** The slice of a Privy `ConnectedWallet` this layer uses (kept structural: no Privy import). */
export interface PrivyWalletLike {
  meta: { id: string };
  disconnect: () => void;
}

/** What the lazy Privy subtree hands to the actions. */
export interface PrivyHandle {
  openWalletPicker: () => void;
  wallets: readonly PrivyWalletLike[];
}

let privyHandle: PrivyHandle | null = null;

export function setPrivyHandle(next: PrivyHandle | null): void {
  privyHandle = next;
}

export function getPrivyHandle(): PrivyHandle | null {
  return privyHandle;
}

/** PrivyProvider throws unless the page is on https or on localhost / 127.0.0.1. */
export function privyCanRunHere(): boolean {
  if (typeof window === 'undefined') return false;
  const { hostname, protocol } = window.location;
  return (
    protocol === 'https:' ||
    protocol === 'chrome-extension:' ||
    hostname === 'localhost' ||
    hostname === '127.0.0.1'
  );
}

type RestorePhase = 'none' | 'expected' | 'running' | 'done';
let restorePhase: RestorePhase = 'none';

/**
 * Mounted by `<WalletBridge />` in Privy mode, before Privy's code has loaded: starts the
 * 8 second ready budget and checks storage for a session to bring back. On an origin where
 * Privy cannot run it reports that instead (the bridge then never downloads Privy).
 * Returns the clean-up.
 */
export function startPrivyBridge(): () => void {
  if (!privyCanRunHere()) {
    walletStore.bridgeFailed(WALLET_INSECURE_ORIGIN_MESSAGE, { retryable: false });
    return () => walletStore.bridgeStopped();
  }
  const stopMirror = mirrorConnection();
  walletStore.bridgeStarting();
  let stopped = false;
  void connectorToRestore().then((connectorId) => {
    if (stopped || !connectorId || restorePhase !== 'none') return;
    restorePhase = 'expected';
    walletStore.expectRestore();
  });
  return () => {
    stopped = true;
    stopMirror();
    walletStore.bridgeStopped();
  };
}

function isWagmiConnected(): boolean {
  return wagmiConfig.state.status === 'connected';
}

/**
 * @privy-io/wagmi turns each Privy wallet into a wagmi connector asynchronously. Wait until the
 * connector with this id exists, then ask wagmi to reconnect through it. `reconnect` only reads
 * `eth_accounts`, so this never opens a wallet prompt, and it is a no-op while another
 * reconnect is running (Privy's own sync calls it too; whichever comes first wins).
 */
async function reconnectThrough(
  connectorId: string,
  options: { attempts: number; waitMs: number },
): Promise<boolean> {
  const deadline = Date.now() + options.waitMs;
  let attemptsLeft = options.attempts;
  while (Date.now() < deadline) {
    if (isWagmiConnected()) return true;
    const known = wagmiConfig.connectors.some((connector) => connector.id === connectorId);
    if (known && wagmiConfig.state.status === 'disconnected' && attemptsLeft > 0) {
      attemptsLeft -= 1;
      await reconnect(wagmiConfig).catch(() => undefined);
      if (isWagmiConnected()) return true;
    }
    await sleep(100);
  }
  return isWagmiConnected();
}

/**
 * Privy mode, on every change of Privy's wallet list: bring the previous session back once.
 * Privy's own restore waits for its hidden embedded-wallet iframe (`useWallets().ready`), which
 * a content blocker can stop forever; an external wallet does not need that iframe, so this
 * restores as soon as Privy lists the wallet.
 */
export async function restorePrivySession(
  wallets: readonly PrivyWalletLike[],
  walletsReady: boolean,
): Promise<void> {
  if (restorePhase !== 'expected') return;
  const connectorId = await connectorToRestore();
  if (restorePhase !== 'expected') return;
  const listed = connectorId !== null && wallets.some((wallet) => wallet.meta.id === connectorId);
  if (!listed) {
    // Nothing to restore, or the wallet no longer authorises this site. While Privy is still
    // collecting wallets, wait for the next call (the store's grace timer caps the wait).
    if (connectorId === null || walletsReady) {
      restorePhase = 'done';
      walletStore.restoreSettled();
    }
    return;
  }
  restorePhase = 'running';
  await reconnectThrough(connectorId, { attempts: 1, waitMs: 3_000 });
  restorePhase = 'done';
  walletStore.restoreSettled();
}

/**
 * Privy mode, after Privy's picker reports a connected wallet: make sure wagmi picks it up.
 * Privy's sync normally does this by itself; this is the safety net for the case where its
 * callback runs before the connector exists or before the "disconnected" marker is cleared.
 */
export async function completePrivyConnect(wallet: PrivyWalletLike): Promise<void> {
  restorePhase = 'done';
  walletStore.connectHandOver();
  const connectorId = wallet.meta.id;
  const storage = wagmiStorage();
  try {
    await storage?.removeItem(`${connectorId}.disconnected`);
    await storage?.setItem('recentConnectorId', connectorId);
  } catch {
    // Storage is best-effort (private mode, quota); the connection itself does not need it.
  }
  await reconnectThrough(connectorId, { attempts: 3, waitMs: 4_000 });
  // On success the store has already left 'connecting' (wagmi's change is mirrored). On failure
  // the store's own sync timeout reports it, so there is nothing to do here.
}
