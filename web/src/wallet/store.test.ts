import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  CONNECT_SYNC_FAILED_MESSAGE,
  NO_BROWSER_WALLET_MESSAGE,
  USER_REJECTED_MESSAGE,
  WALLET_INSECURE_ORIGIN_MESSAGE,
  WALLET_SERVICE_FAILED_MESSAGE,
  WALLET_SERVICE_TIMEOUT_MESSAGE,
} from './errors';
import {
  CONNECT_SYNC_TIMEOUT_MS,
  type ConnectionSnapshot,
  createWalletStore,
  PRIVY_READY_TIMEOUT_MS,
  RESTORE_GRACE_MS,
} from './store';

const ADDRESS = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';

function connection(
  status: ConnectionSnapshot['status'],
  overrides: Partial<ConnectionSnapshot> = {},
): ConnectionSnapshot {
  const live = status !== 'disconnected';
  return {
    status,
    address: live ? ADDRESS : undefined,
    chainId: live ? 1301 : undefined,
    connectorName: live ? 'MetaMask' : undefined,
    ...overrides,
  };
}

const NOT_YET = { address: undefined, chainId: undefined, connectorName: undefined };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('fallback (injected) mode', () => {
  test('is loading until the bridge mounts, then disconnected when a wallet is present', () => {
    const store = createWalletStore('injected');
    expect(store.getView()).toMatchObject({ mode: 'injected', status: 'loading' });

    store.setBrowserWallet(true);
    store.bridgeReady();
    expect(store.getView()).toMatchObject({
      status: 'disconnected',
      isConnected: false,
      address: undefined,
      chainId: undefined,
      connectorName: undefined,
      unavailableReason: null,
      unavailableCode: null,
      canRetry: false,
      error: null,
    });
  });

  test('no browser wallet: unavailable with the legacy message, and it recovers', () => {
    const store = createWalletStore('injected');
    store.bridgeReady();
    expect(store.getView()).toMatchObject({
      status: 'unavailable',
      unavailableCode: 'no-browser-wallet',
      unavailableReason: NO_BROWSER_WALLET_MESSAGE,
      canRetry: true,
    });
    expect(NO_BROWSER_WALLET_MESSAGE).toBe(
      'No browser wallet detected. Read-only telemetry, backtesting, and position inspection work without a wallet.',
    );

    // A wallet that injects late (or after retry()) makes connecting possible again.
    store.setBrowserWallet(true);
    expect(store.getView()).toMatchObject({ status: 'disconnected', unavailableReason: null });
  });

  test('a silent reconnect on load is "loading", never "connecting"', () => {
    const store = createWalletStore('injected');
    store.setBrowserWallet(true);
    // startInjectedBridge(): reconnect() flips wagmi first, then the bridge reports ready.
    store.setConnection(connection('connecting', NOT_YET));
    store.bridgeReady();
    expect(store.getView().status).toBe('loading');

    store.setConnection(connection('disconnected'));
    expect(store.getView().status).toBe('disconnected');
  });

  test('a restored session shows the persisted address while wagmi re-checks it', () => {
    const store = createWalletStore('injected');
    store.setBrowserWallet(true);
    store.setConnection(connection('reconnecting'));
    store.bridgeReady();
    expect(store.getView()).toMatchObject({
      status: 'connected',
      isConnected: true,
      address: ADDRESS,
      chainId: 1301,
      connectorName: 'MetaMask',
    });

    store.setConnection(connection('connected'));
    expect(store.getView().status).toBe('connected');

    // The wallet no longer authorises the site: back to disconnected, fields cleared.
    store.setConnection(connection('disconnected'));
    expect(store.getView()).toMatchObject({
      status: 'disconnected',
      isConnected: false,
      address: undefined,
      chainId: undefined,
      connectorName: undefined,
    });
  });

  test('reconnecting without a persisted address is loading', () => {
    const store = createWalletStore('injected');
    store.setBrowserWallet(true);
    store.bridgeReady();
    store.setConnection(connection('reconnecting', NOT_YET));
    expect(store.getView().status).toBe('loading');
  });

  test('user connect: connecting, then connected with the wallet chain as it is', () => {
    const store = createWalletStore('injected');
    store.setBrowserWallet(true);
    store.bridgeReady();

    store.connectStarted();
    store.setConnection(connection('connecting', NOT_YET));
    expect(store.getView().status).toBe('connecting');

    // Chain 1 is not one of the app's chains; it is reported untouched.
    store.setConnection(connection('connected', { chainId: 1 }));
    store.connectSettled();
    expect(store.getView()).toMatchObject({ status: 'connected', chainId: 1, address: ADDRESS });
    expect(store.getState().connectPending).toBe(false);
  });

  test('a rejected connect goes back to disconnected with a plain-words error', () => {
    const store = createWalletStore('injected');
    store.setBrowserWallet(true);
    store.bridgeReady();

    store.connectStarted();
    store.setConnection(connection('connecting', NOT_YET));
    store.setConnection(connection('disconnected'));
    store.connectSettled({ code: 'user-rejected', message: USER_REJECTED_MESSAGE });
    expect(store.getView()).toMatchObject({
      status: 'disconnected',
      error: 'You cancelled in your wallet.',
      errorCode: 'user-rejected',
    });

    store.clearError();
    expect(store.getView()).toMatchObject({ error: null, errorCode: null });
  });

  test('connect with no wallet keeps the status unavailable and sets the legacy error', () => {
    const store = createWalletStore('injected');
    store.bridgeReady();
    store.connectStarted();
    expect(store.getView().status).toBe('connecting');
    store.connectSettled({ code: 'no-browser-wallet', message: NO_BROWSER_WALLET_MESSAGE });
    expect(store.getView()).toMatchObject({
      status: 'unavailable',
      error: NO_BROWSER_WALLET_MESSAGE,
      errorCode: 'no-browser-wallet',
    });
  });

  test('a new connect attempt and a successful connection both clear the old error', () => {
    const store = createWalletStore('injected');
    store.setBrowserWallet(true);
    store.bridgeReady();
    store.setError({ code: 'failed', message: 'boom' });
    store.connectStarted();
    expect(store.getView().error).toBeNull();

    store.setError({ code: 'failed', message: 'boom' });
    store.setConnection(connection('connected'));
    expect(store.getView().error).toBeNull();
  });

  test('switchChain: pending flag, error on failure, cleared by the next attempt', () => {
    const store = createWalletStore('injected');
    store.setBrowserWallet(true);
    store.bridgeReady();
    store.setConnection(connection('connected', { chainId: 1 }));

    store.switchStarted(1301);
    expect(store.getView()).toMatchObject({ isSwitchingChain: true, status: 'connected' });
    store.switchSettled({ code: 'user-rejected', message: USER_REJECTED_MESSAGE });
    expect(store.getView()).toMatchObject({
      isSwitchingChain: false,
      error: USER_REJECTED_MESSAGE,
      chainId: 1,
    });

    store.switchStarted(1301);
    expect(store.getView().error).toBeNull();
    store.setConnection(connection('connected', { chainId: 1301 }));
    store.switchSettled();
    expect(store.getView()).toMatchObject({ isSwitchingChain: false, chainId: 1301, error: null });
  });

  test('retry() does nothing unless the wallet is unavailable', () => {
    const store = createWalletStore('injected');
    store.setBrowserWallet(true);
    store.bridgeReady();
    store.retry();
    expect(store.getState().attempt).toBe(0);
  });

  test('the bridge unmounting puts the store back to loading', () => {
    const store = createWalletStore('injected');
    store.setBrowserWallet(true);
    store.bridgeReady();
    store.bridgeStopped();
    expect(store.getView().status).toBe('loading');
  });
});

describe('Privy mode', () => {
  test('loading until Privy is ready, then disconnected (a missing browser wallet is fine)', () => {
    const store = createWalletStore('privy');
    expect(store.getView()).toMatchObject({ mode: 'privy', status: 'loading' });
    store.bridgeStarting();
    expect(store.getView().status).toBe('loading');

    vi.advanceTimersByTime(1_200);
    store.bridgeReady();
    expect(store.getView()).toMatchObject({ status: 'disconnected', unavailableReason: null });

    // The timeout was cancelled by ready.
    vi.advanceTimersByTime(PRIVY_READY_TIMEOUT_MS * 2);
    expect(store.getView().status).toBe('disconnected');
  });

  test('8 second timeout: unavailable with a reason and retry', () => {
    const store = createWalletStore('privy');
    store.bridgeStarting();
    expect(PRIVY_READY_TIMEOUT_MS).toBe(8_000);

    vi.advanceTimersByTime(7_999);
    expect(store.getView().status).toBe('loading');

    vi.advanceTimersByTime(1);
    expect(store.getView()).toMatchObject({
      status: 'unavailable',
      unavailableCode: 'wallet-service-timeout',
      unavailableReason: WALLET_SERVICE_TIMEOUT_MESSAGE,
      canRetry: true,
      isConnected: false,
    });
  });

  test('retry() restarts the start-up and its 8 second budget', () => {
    const store = createWalletStore('privy');
    store.bridgeStarting();
    vi.advanceTimersByTime(PRIVY_READY_TIMEOUT_MS);
    expect(store.getView().status).toBe('unavailable');

    store.retry();
    expect(store.getState().attempt).toBe(1);
    expect(store.getView()).toMatchObject({ status: 'loading', unavailableReason: null });

    vi.advanceTimersByTime(PRIVY_READY_TIMEOUT_MS - 1);
    expect(store.getView().status).toBe('loading');
    vi.advanceTimersByTime(1);
    expect(store.getView().status).toBe('unavailable');

    store.retry();
    vi.advanceTimersByTime(500);
    store.bridgeReady();
    expect(store.getState().attempt).toBe(2);
    expect(store.getView().status).toBe('disconnected');
  });

  test('Privy becoming ready after the timeout recovers without a retry', () => {
    const store = createWalletStore('privy');
    store.bridgeStarting();
    vi.advanceTimersByTime(PRIVY_READY_TIMEOUT_MS + 3_000);
    expect(store.getView().status).toBe('unavailable');
    store.bridgeReady();
    expect(store.getView()).toMatchObject({ status: 'disconnected', canRetry: false });
  });

  test('a failed load or a crash is unavailable with retry', () => {
    const store = createWalletStore('privy');
    store.bridgeStarting();
    store.bridgeFailed();
    expect(store.getView()).toMatchObject({
      status: 'unavailable',
      unavailableCode: 'wallet-service-failed',
      unavailableReason: WALLET_SERVICE_FAILED_MESSAGE,
      canRetry: true,
    });
    // The pending ready-timeout must not overwrite the failure.
    vi.advanceTimersByTime(PRIVY_READY_TIMEOUT_MS);
    expect(store.getView().unavailableCode).toBe('wallet-service-failed');
  });

  test('an origin that can never run Privy is unavailable without retry', () => {
    const store = createWalletStore('privy');
    store.bridgeFailed(WALLET_INSECURE_ORIGIN_MESSAGE, { retryable: false });
    expect(store.getView()).toMatchObject({
      status: 'unavailable',
      unavailableReason: WALLET_INSECURE_ORIGIN_MESSAGE,
      canRetry: false,
    });
    store.retry();
    expect(store.getState().attempt).toBe(0);
    expect(store.getView().status).toBe('unavailable');
  });

  test('the wallet picker being open is "connecting"; closing it is "disconnected"', () => {
    const store = createWalletStore('privy');
    store.bridgeStarting();
    store.bridgeReady();
    store.setModalOpen(true);
    expect(store.getView().status).toBe('connecting');
    store.setModalOpen(false);
    expect(store.getView()).toMatchObject({ status: 'disconnected', error: null });
  });

  test('after Privy reports a wallet, stays connecting until wagmi has the connection', () => {
    const store = createWalletStore('privy');
    store.bridgeStarting();
    store.bridgeReady();
    store.setModalOpen(true);
    store.connectHandOver();
    store.setModalOpen(false);
    expect(store.getView().status).toBe('connecting');

    store.setConnection(connection('connecting', NOT_YET));
    expect(store.getView().status).toBe('connecting');
    store.setConnection(connection('connected', { chainId: 130 }));
    expect(store.getView()).toMatchObject({ status: 'connected', chainId: 130, error: null });

    // The hand-over timeout was cancelled by the connection.
    vi.advanceTimersByTime(CONNECT_SYNC_TIMEOUT_MS * 2);
    expect(store.getView()).toMatchObject({ status: 'connected', error: null });
  });

  test('a hand-over that never completes ends with an error instead of hanging', () => {
    const store = createWalletStore('privy');
    store.bridgeStarting();
    store.bridgeReady();
    store.connectHandOver();
    vi.advanceTimersByTime(CONNECT_SYNC_TIMEOUT_MS - 1);
    expect(store.getView().status).toBe('connecting');
    vi.advanceTimersByTime(1);
    expect(store.getView()).toMatchObject({
      status: 'disconnected',
      error: CONNECT_SYNC_FAILED_MESSAGE,
      errorCode: 'failed',
    });
  });

  test('an expected session keeps the status on loading until it is back', () => {
    const store = createWalletStore('privy');
    store.bridgeStarting();
    store.expectRestore();
    store.bridgeReady();
    expect(store.getView().status).toBe('loading');

    store.setConnection(connection('reconnecting', NOT_YET));
    expect(store.getView().status).toBe('loading');
    store.setConnection(connection('connected'));
    expect(store.getView()).toMatchObject({ status: 'connected', address: ADDRESS });
    expect(store.getState().restoring).toBe(false);
  });

  test('a restore that finds nothing settles to disconnected', () => {
    const store = createWalletStore('privy');
    store.bridgeStarting();
    store.expectRestore();
    store.bridgeReady();
    store.restoreSettled();
    expect(store.getView().status).toBe('disconnected');
  });

  test('a restore that never settles is capped by the grace period after ready', () => {
    const store = createWalletStore('privy');
    store.bridgeStarting();
    store.expectRestore();
    // The grace period only starts once Privy is ready.
    vi.advanceTimersByTime(RESTORE_GRACE_MS + 1_000);
    store.bridgeReady();
    expect(store.getView().status).toBe('loading');
    vi.advanceTimersByTime(RESTORE_GRACE_MS - 1);
    expect(store.getView().status).toBe('loading');
    vi.advanceTimersByTime(1);
    expect(store.getView().status).toBe('disconnected');
  });

  test('a restore announced after ready starts the grace period then', () => {
    const store = createWalletStore('privy');
    store.bridgeStarting();
    store.bridgeReady();
    store.expectRestore();
    expect(store.getView().status).toBe('loading');
    vi.advanceTimersByTime(RESTORE_GRACE_MS);
    expect(store.getView().status).toBe('disconnected');
  });

  test('a connection wins over a start-up that timed out or failed', () => {
    const store = createWalletStore('privy');
    store.bridgeStarting();
    store.setConnection(connection('connected'));
    vi.advanceTimersByTime(PRIVY_READY_TIMEOUT_MS);
    expect(store.getView()).toMatchObject({ status: 'connected', unavailableReason: null });
  });

  test('the bridge unmounting cancels every timer', () => {
    const store = createWalletStore('privy');
    store.bridgeStarting();
    store.expectRestore();
    store.connectHandOver();
    store.bridgeStopped();
    vi.advanceTimersByTime(60_000);
    expect(store.getView()).toMatchObject({ status: 'loading', error: null });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('subscriptions', () => {
  test('the view object is reused when nothing the UI reads has changed', () => {
    const store = createWalletStore('injected');
    store.setBrowserWallet(true);
    store.bridgeReady();
    store.setConnection(connection('connected'));

    const before = store.getView();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.setConnection(connection('connected'));
    store.setBrowserWallet(true);
    store.clearError();
    store.bridgeReady();
    expect(listener).not.toHaveBeenCalled();
    expect(store.getView()).toBe(before);

    store.setConnection(connection('connected', { chainId: 130 }));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getView()).not.toBe(before);
    expect(store.getView().chainId).toBe(130);
    unsubscribe();
  });
});
