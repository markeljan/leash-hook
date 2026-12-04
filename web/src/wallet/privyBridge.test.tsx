import { act, cleanup, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  WALLET_INSECURE_ORIGIN_MESSAGE,
  WALLET_SERVICE_FAILED_MESSAGE,
  WALLET_SERVICE_TIMEOUT_MESSAGE,
} from './errors';

/**
 * Privy mode, the part that ships in the first chunk: <WalletBridge /> with a 25-character app
 * ID. Privy itself is replaced by a stand-in for `./privy/PrivyRuntime` (the real one needs
 * Privy's servers; it is exercised in headless Chrome, see the wallet notes), so these tests
 * pin what the shell does around it: never blocking the page, the 8 second budget, retry,
 * crash containment, and when connect() may open the picker.
 */

type WalletModule = typeof import('./index');
type RuntimeModule = typeof import('./runtime');

const FAKE_APP_ID = 'x'.repeat(25);

const fakePrivy = {
  mounts: 0,
  crashOnRender: false,
  failImport: false,
};

function FakeRuntime() {
  if (fakePrivy.crashOnRender) throw new Error('Privy blew up');
  useEffect(() => {
    fakePrivy.mounts += 1;
  }, []);
  return null;
}

function Probe({ useWallet }: { useWallet: WalletModule['useWallet'] }) {
  const state = useWallet();
  return (
    <p data-testid="app">
      {state.mode} {state.status}
    </p>
  );
}

async function loadPage(): Promise<{ wallet: WalletModule; runtime: RuntimeModule }> {
  cleanup();
  vi.resetModules();
  vi.doMock('./privy/PrivyRuntime', () => {
    if (fakePrivy.failImport) throw new Error('chunk failed to load');
    return { PrivyRuntime: FakeRuntime };
  });
  const wallet = await import('./index');
  const runtime = await import('./runtime');
  render(
    <>
      <wallet.WalletBridge />
      <Probe useWallet={wallet.useWallet} />
    </>,
  );
  return { wallet, runtime };
}

/** Lets the dynamic import of the runtime and the effects after it settle. */
async function flush() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('VITE_PRIVY_APP_ID', FAKE_APP_ID);
  window.localStorage.clear();
  fakePrivy.mounts = 0;
  fakePrivy.crashOnRender = false;
  fakePrivy.failImport = false;
});

afterEach(() => {
  cleanup();
  vi.doUnmock('./privy/PrivyRuntime');
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('<WalletBridge /> in Privy mode', () => {
  test('the app renders at once; Privy loads beside it and reports ready', async () => {
    const { wallet, runtime } = await loadPage();
    expect(wallet.walletMode).toBe('privy');
    expect(wallet.hasPrivy).toBe(true);
    // Before Privy's chunk has even arrived the sibling is on screen.
    expect(screen.getByTestId('app').textContent).toBe('privy loading');
    expect(fakePrivy.mounts).toBe(0);

    await flush();
    expect(fakePrivy.mounts).toBe(1);
    expect(wallet.getWalletState().status).toBe('loading');

    act(() => runtime.walletStore.bridgeReady());
    expect(screen.getByTestId('app').textContent).toBe('privy disconnected');
  });

  test('Privy never ready: unavailable after 8 seconds, retry() starts Privy again', async () => {
    const { wallet, runtime } = await loadPage();
    await flush();

    await advance(7_999);
    expect(wallet.getWalletState().status).toBe('loading');
    await advance(1);
    expect(wallet.getWalletState()).toMatchObject({
      status: 'unavailable',
      unavailableCode: 'wallet-service-timeout',
      unavailableReason: WALLET_SERVICE_TIMEOUT_MESSAGE,
      canRetry: true,
    });
    expect(screen.getByTestId('app').textContent).toBe('privy unavailable');

    act(() => wallet.retry());
    await flush();
    expect(wallet.getWalletState().status).toBe('loading');
    // The Privy subtree was unmounted and mounted again.
    expect(fakePrivy.mounts).toBe(2);

    act(() => runtime.walletStore.bridgeReady());
    expect(wallet.getWalletState()).toMatchObject({ status: 'disconnected', canRetry: false });
  });

  test('a crash inside Privy stops at the bridge: the app stays up, retry() recovers', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fakePrivy.crashOnRender = true;
    const { wallet, runtime } = await loadPage();
    await flush();
    expect(wallet.getWalletState()).toMatchObject({
      status: 'unavailable',
      unavailableCode: 'wallet-service-failed',
      unavailableReason: WALLET_SERVICE_FAILED_MESSAGE,
      canRetry: true,
    });
    expect(screen.getByTestId('app').textContent).toBe('privy unavailable');

    fakePrivy.crashOnRender = false;
    act(() => wallet.retry());
    await flush();
    expect(fakePrivy.mounts).toBe(1);
    act(() => runtime.walletStore.bridgeReady());
    expect(screen.getByTestId('app').textContent).toBe('privy disconnected');
    consoleError.mockRestore();
  });

  test("Privy's chunk failing to download is unavailable, not a broken page", async () => {
    fakePrivy.failImport = true;
    const { wallet } = await loadPage();
    await flush();
    expect(wallet.getWalletState()).toMatchObject({
      status: 'unavailable',
      unavailableCode: 'wallet-service-failed',
      canRetry: true,
    });
    expect(screen.getByTestId('app').textContent).toBe('privy unavailable');
    expect(fakePrivy.mounts).toBe(0);
  });

  test('on an origin Privy refuses, Privy is never started and no retry is offered', async () => {
    vi.stubGlobal('location', { protocol: 'http:', hostname: '192.168.1.20' });
    const { wallet } = await loadPage();
    await flush();
    expect(wallet.getWalletState()).toMatchObject({
      status: 'unavailable',
      unavailableReason: WALLET_INSECURE_ORIGIN_MESSAGE,
      canRetry: false,
    });
    expect(fakePrivy.mounts).toBe(0);
    await advance(10_000);
    expect(fakePrivy.mounts).toBe(0);
    expect(screen.getByTestId('app').textContent).toBe('privy unavailable');
  });

  test('connect() opens the picker only when Privy is ready and nothing is in flight', async () => {
    const { wallet, runtime } = await loadPage();
    await flush();
    const openWalletPicker = vi.fn();
    runtime.setPrivyHandle({ openWalletPicker, wallets: [] });

    // Still loading: Privy would show an empty overlay, so nothing is opened.
    wallet.connect();
    expect(openWalletPicker).not.toHaveBeenCalled();

    act(() => runtime.walletStore.bridgeReady());
    wallet.connect();
    expect(openWalletPicker).toHaveBeenCalledTimes(1);

    // The picker is open (status 'connecting'): a second click does not stack another one.
    act(() => runtime.walletStore.setModalOpen(true));
    expect(wallet.getWalletState().status).toBe('connecting');
    wallet.connect();
    expect(openWalletPicker).toHaveBeenCalledTimes(1);

    // Closed without choosing a wallet: back to disconnected, no error.
    act(() => runtime.walletStore.setModalOpen(false));
    expect(wallet.getWalletState()).toMatchObject({ status: 'disconnected', error: null });

    // A new attempt drops the error left by the previous one.
    act(() => runtime.walletStore.setError({ code: 'failed', message: 'It did not work.' }));
    expect(wallet.getWalletState().error).toBe('It did not work.');
    act(() => wallet.connect());
    expect(openWalletPicker).toHaveBeenCalledTimes(2);
    expect(wallet.getWalletState().error).toBeNull();

    // Timed out: still nothing to open.
    act(() => runtime.walletStore.bridgeStarting());
    await advance(8_000);
    wallet.connect();
    expect(openWalletPicker).toHaveBeenCalledTimes(2);
  });

  test("disconnect() also ends Privy's own wallet connections", async () => {
    const { wallet, runtime } = await loadPage();
    await flush();
    const first = { meta: { id: 'io.metamask' }, disconnect: vi.fn() };
    const second = {
      meta: { id: 'wallet_connect_v2' },
      disconnect: vi.fn(() => {
        throw new Error('cannot disconnect programmatically');
      }),
    };
    runtime.setPrivyHandle({ openWalletPicker: vi.fn(), wallets: [first, second] });
    act(() => runtime.walletStore.bridgeReady());

    await act(async () => {
      await wallet.disconnect();
    });
    expect(first.disconnect).toHaveBeenCalledTimes(1);
    expect(second.disconnect).toHaveBeenCalledTimes(1);
    expect(wallet.getWalletState()).toMatchObject({ status: 'disconnected', error: null });
  });
});
