import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { NetworkProvider } from '../hooks/useNetwork';
import type { Wallet } from '../wallet';
import { WalletChip } from './WalletChip';
import { WalletNotice } from './WalletNotice';

const mocks = vi.hoisted(() => ({ wallet: null as unknown }));

vi.mock('../wallet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../wallet')>()),
  useWallet: () => mocks.wallet,
}));

const ADDRESS = '0x00000000000000000000000000000000000000A1';
const SHORT = '0x0000…00A1';
/** The app starts on Unichain Sepolia. */
const APP_CHAIN = 1301;

function setWallet(overrides: Partial<Wallet>): Wallet {
  const wallet: Wallet = {
    mode: 'injected',
    status: 'disconnected',
    address: undefined,
    chainId: undefined,
    connectorName: undefined,
    isConnected: false,
    isSwitchingChain: false,
    error: null,
    errorCode: null,
    unavailableReason: null,
    unavailableCode: null,
    canRetry: false,
    connect: vi.fn<Wallet['connect']>(),
    disconnect: vi.fn<Wallet['disconnect']>(),
    switchChain: vi.fn<Wallet['switchChain']>(),
    // The shell never writes; the generic signature is not worth restating for a mock.
    writeContract: vi.fn() as unknown as Wallet['writeContract'],
    retry: vi.fn<Wallet['retry']>(),
    clearError: vi.fn<Wallet['clearError']>(),
    ...overrides,
  };
  mocks.wallet = wallet;
  return wallet;
}

function connected(overrides: Partial<Wallet> = {}): Wallet {
  return setWallet({
    status: 'connected',
    isConnected: true,
    address: ADDRESS,
    chainId: APP_CHAIN,
    connectorName: 'Browser wallet',
    ...overrides,
  });
}

function renderChip() {
  return render(
    <NetworkProvider>
      <WalletChip />
      <WalletNotice />
    </NetworkProvider>,
  );
}

const menuLabels = () =>
  within(screen.getByRole('menu', { name: 'Wallet' }))
    .getAllByRole('menuitem')
    .map((item) => item.textContent);

beforeEach(() => {
  setWallet({});
});

afterEach(() => {
  cleanup();
});

describe('WalletChip', () => {
  test('loading: a placeholder, no button to press', () => {
    setWallet({ status: 'loading' });
    renderChip();
    expect(screen.getByRole('status').textContent).toBe('Checking wallet…');
    expect(screen.queryByRole('button')).toBeNull();
  });

  test('unavailable, no browser wallet: says so, explains, offers Try again', () => {
    const wallet = setWallet({
      status: 'unavailable',
      unavailableCode: 'no-browser-wallet',
      unavailableReason: 'No browser wallet detected.',
      canRetry: true,
    });
    renderChip();
    expect(screen.queryByRole('button', { name: 'Connect wallet' })).toBeNull();
    const chip = screen.getByRole('button', { name: 'No wallet found' });
    expect(chip.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(chip);
    expect(chip.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('No browser wallet found.')).toBeDefined();
    expect(
      screen.getByText(/You only need a wallet to deposit or change a position\./),
    ).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(wallet.retry).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByText('No browser wallet found.')).toBeNull();
    expect(document.activeElement).toBe(chip);
  });

  test('unavailable, cannot retry: shows the reason and no Try again', () => {
    const reason =
      'Wallets can only connect on https or on localhost. Open the app there to connect; reading works here.';
    setWallet({
      mode: 'privy',
      status: 'unavailable',
      unavailableCode: 'wallet-service-failed',
      unavailableReason: reason,
      canRetry: false,
    });
    renderChip();
    fireEvent.click(screen.getByRole('button', { name: 'Wallet unavailable' }));
    expect(screen.getByText(reason)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  test('disconnected: "Connect wallet" clears the old error and connects', () => {
    const wallet = setWallet({ status: 'disconnected' });
    renderChip();
    fireEvent.click(screen.getByRole('button', { name: 'Connect wallet' }));
    expect(wallet.clearError).toHaveBeenCalledTimes(1);
    expect(wallet.connect).toHaveBeenCalledTimes(1);
  });

  test('connecting: the button waits and ignores presses', () => {
    const wallet = setWallet({ status: 'connecting' });
    renderChip();
    const button = screen.getByRole('button', { name: /Waiting for wallet/ });
    expect(button.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(button);
    expect(wallet.connect).not.toHaveBeenCalled();
  });

  test('connected: short address, and a menu with copy, explorer and disconnect', () => {
    const wallet = connected();
    renderChip();
    const chip = screen.getByRole('button', { name: `Wallet ${SHORT}, open wallet menu` });
    expect(chip.getAttribute('aria-haspopup')).toBe('menu');
    expect(chip.textContent).toBe(SHORT);
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.click(chip);
    expect(chip.getAttribute('aria-expanded')).toBe('true');
    expect(menuLabels()).toEqual([
      'Copy address',
      'View on explorer (opens in a new tab)',
      'Disconnect',
    ]);
    // Opening moves focus to the first item; the arrow keys move through the menu and wrap.
    const items = within(screen.getByRole('menu')).getAllByRole('menuitem');
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[2]);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Home' });
    expect(document.activeElement).toBe(items[0]);
    expect(items[1]?.getAttribute('href')).toMatch(new RegExp(`/address/${ADDRESS}$`));
    expect(screen.getByText('Browser wallet')).toBeDefined();

    // Escape closes it and gives focus back to the chip.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(chip);

    // A press outside closes it too.
    fireEvent.click(chip);
    expect(screen.getByRole('menu')).toBeDefined();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.click(chip);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Disconnect' }));
    expect(wallet.disconnect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  test('connected on another chain: the chip says so and the menu offers the switch', () => {
    const wallet = connected({ chainId: 1 });
    renderChip();
    const chip = screen.getByRole('button', {
      name: `Wallet ${SHORT}, on another network, open wallet menu`,
    });
    fireEvent.keyDown(chip, { key: 'ArrowDown' });
    expect(menuLabels()).toEqual([
      'Copy address',
      'View on explorer (opens in a new tab)',
      'Switch wallet to Unichain Sepolia',
      'Disconnect',
    ]);
    expect(screen.getByText(/Your wallet is on chain 1\./)).toBeDefined();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Switch wallet to Unichain Sepolia' }));
    expect(wallet.clearError).toHaveBeenCalledTimes(1);
    expect(wallet.switchChain).toHaveBeenCalledWith(APP_CHAIN);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  test('while the wallet is switching, the switch item waits', () => {
    const wallet = connected({ chainId: 1, isSwitchingChain: true });
    renderChip();
    fireEvent.click(screen.getByRole('button', { name: /open wallet menu/ }));
    const item = screen.getByRole('menuitem', { name: 'Switching…' });
    expect(item.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(item);
    expect(wallet.switchChain).not.toHaveBeenCalled();
  });
});

describe('WalletNotice', () => {
  test('nothing without an error', () => {
    setWallet({ status: 'disconnected' });
    renderChip();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Dismiss wallet notice' })).toBeNull();
  });

  test('a failed connect or switch is shown and can be dismissed', () => {
    const wallet = setWallet({
      status: 'disconnected',
      error: 'An error occurred when attempting to switch chain.',
      errorCode: 'failed',
    });
    renderChip();
    expect(screen.getByRole('alert').textContent).toContain(
      'An error occurred when attempting to switch chain.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss wallet notice' }));
    expect(wallet.clearError).toHaveBeenCalledTimes(1);
  });

  test('a cancelled prompt is a quiet notice, not an alert', () => {
    setWallet({
      status: 'disconnected',
      error: 'You cancelled in your wallet.',
      errorCode: 'user-rejected',
    });
    renderChip();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('You cancelled in your wallet.')).toBeDefined();
  });
});
