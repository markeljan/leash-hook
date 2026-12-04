import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { IDLE_TX, type TxState, type TxStepState } from '../../data';
import { createTestNetwork, TestProviders } from '../../data/testing/testNetwork';
import type { NetworkContextValue } from '../../hooks/useNetwork';
import type { PlainError } from '../../lib/errors';
import type { Wallet } from '../../wallet';
import {
  ClosedBlockWait,
  ConnectPrompt,
  EmptyView,
  ErrorNotice,
  LoadingView,
  NetworkUnreachable,
  NoPositions,
  NotDeployed,
  SkeletonCards,
  SkeletonList,
  SkeletonStatRow,
  TxError,
  TxProgress,
  TxSuccess,
  txBusyLabel,
  txProgressRows,
  WalletReadinessNotice,
  WrongNetwork,
} from './index';

const mocks = vi.hoisted(() => ({
  wallet: null as unknown,
  refreshAll: vi.fn<() => Promise<void>>(),
}));

vi.mock('../../wallet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../wallet')>()),
  useWallet: () => mocks.wallet,
}));

vi.mock('../../data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data')>()),
  refreshAll: mocks.refreshAll,
}));

const ADDRESS = '0x00000000000000000000000000000000000000A1';
const HASH = `0x${'1'.repeat(64)}` as const;
const EXPLORER = 'https://explorer.example';
const EXPLANATION =
  'You can still explore prices, comparisons and positions. You only need a wallet to deposit or change a position.';

function setWallet(overrides: Partial<Wallet> = {}): Wallet {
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
    // No view writes; the generic signature is not worth restating for a mock.
    writeContract: vi.fn() as unknown as Wallet['writeContract'],
    retry: vi.fn<Wallet['retry']>(),
    clearError: vi.fn<Wallet['clearError']>(),
    ...overrides,
  };
  mocks.wallet = wallet;
  return wallet;
}

function connected(chainId: number, overrides: Partial<Wallet> = {}): Wallet {
  return setWallet({
    status: 'connected',
    isConnected: true,
    address: ADDRESS,
    chainId,
    connectorName: 'Browser wallet',
    ...overrides,
  });
}

/**
 * Renders a view inside the two providers and a router that knows the app's paths, so `Link`
 * works. The router's first render is asynchronous: wait for the "ready" marker.
 */
async function show(ui: ReactNode, network: NetworkContextValue = createTestNetwork()) {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        {ui}
        <span data-testid="ready" />
      </>
    ),
  });
  const routeTree = rootRoute.addChildren(
    ['/', '/compare', '/deposit', '/positions', '/settings'].map((path) =>
      createRoute({ getParentRoute: () => rootRoute, path, component: () => null }),
    ),
  );
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <TestProviders network={network}>
      <RouterProvider router={router as never} />
    </TestProviders>,
  );
  await screen.findByTestId('ready');
}

beforeEach(() => {
  setWallet();
  mocks.refreshAll.mockReset();
  mocks.refreshAll.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
});

describe('ConnectPrompt, for every wallet status', () => {
  test('loading: a placeholder, no button and no "no wallet" copy', async () => {
    setWallet({ status: 'loading' });
    await show(<ConnectPrompt />);
    expect(screen.getByRole('status').textContent).toBe('Checking your wallet…');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(/No wallet connected/)).toBeNull();
  });

  test('unavailable, no browser wallet: the design wording and Try again', async () => {
    const wallet = setWallet({
      status: 'unavailable',
      unavailableCode: 'no-browser-wallet',
      unavailableReason: 'No browser wallet detected.',
      canRetry: true,
    });
    await show(<ConnectPrompt />);
    expect(screen.getByText('No browser wallet found.')).toBeTruthy();
    expect(screen.getByText(EXPLANATION, { exact: false })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Connect wallet' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(wallet.retry).toHaveBeenCalledTimes(1);
  });

  test('unavailable for another reason: the wallet layer sentence, no retry when it cannot help', async () => {
    setWallet({
      status: 'unavailable',
      unavailableCode: 'wallet-service-failed',
      unavailableReason: 'Wallets can only connect on https or on localhost.',
      canRetry: false,
    });
    await show(<ConnectPrompt />);
    expect(screen.getByText('Wallet unavailable.')).toBeTruthy();
    expect(
      screen.getByText('Wallets can only connect on https or on localhost.', { exact: false }),
    ).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  test('disconnected: says what a wallet is for and connects', async () => {
    const wallet = setWallet({ status: 'disconnected' });
    await show(<ConnectPrompt />);
    expect(screen.getByText('No wallet connected.')).toBeTruthy();
    expect(screen.getByText(EXPLANATION, { exact: false })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Connect wallet' }));
    expect(wallet.connect).toHaveBeenCalledTimes(1);
  });

  test('disconnected: the screen can say what connecting unlocks here', async () => {
    setWallet({ status: 'disconnected' });
    await show(<ConnectPrompt>Connect to see the fees you can claim.</ConnectPrompt>);
    expect(
      screen.getByText('Connect to see the fees you can claim.', { exact: false }),
    ).toBeTruthy();
    expect(screen.queryByText(EXPLANATION, { exact: false })).toBeNull();
  });

  test('connecting: the button waits for the wallet and ignores clicks', async () => {
    const wallet = setWallet({ status: 'connecting' });
    await show(<ConnectPrompt />);
    const button = screen.getByRole('button', { name: 'Waiting for wallet' });
    expect(button.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(button);
    expect(wallet.connect).not.toHaveBeenCalled();
  });

  test('connected: nothing', async () => {
    connected(1301);
    await show(<ConnectPrompt />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText(/wallet/i)).toBeNull();
  });

  test('a wallet error is not repeated here (the shell shows it)', async () => {
    setWallet({ status: 'disconnected', error: 'You cancelled in your wallet.' });
    await show(<ConnectPrompt />);
    expect(screen.queryByText('You cancelled in your wallet.')).toBeNull();
  });
});

describe('WrongNetwork', () => {
  test('names both chains and switches the wallet to the app chain', async () => {
    const wallet = connected(1);
    await show(<WrongNetwork />);
    expect(screen.getByText('Your wallet is on chain 1.')).toBeTruthy();
    expect(
      screen.getByText(
        'This pool lives on Unichain Sepolia, so nothing can be sent until you switch.',
        { exact: false },
      ),
    ).toBeTruthy();
    expect(screen.getByText('Reading still works. Only actions are held back.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Unichain Sepolia' }));
    expect(wallet.switchChain).toHaveBeenCalledWith(1301);
  });

  test('while the wallet is asked to switch the button is busy', async () => {
    const wallet = connected(1, { isSwitchingChain: true });
    await show(<WrongNetwork />);
    const button = screen.getByRole('button', { name: 'Waiting for wallet' });
    fireEvent.click(button);
    expect(wallet.switchChain).not.toHaveBeenCalled();
  });

  test('nothing when the wallet is on the app chain, or not connected', async () => {
    connected(1301);
    await show(<WrongNetwork />);
    expect(screen.queryByRole('button')).toBeNull();
    cleanup();
    setWallet({ status: 'disconnected' });
    await show(<WrongNetwork />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  test('WalletReadinessNotice picks the prompt or the wrong-network state', async () => {
    setWallet({ status: 'disconnected' });
    await show(<WalletReadinessNotice />);
    expect(screen.getByRole('button', { name: 'Connect wallet' })).toBeTruthy();
    cleanup();
    connected(1);
    await show(<WalletReadinessNotice />);
    expect(screen.getByRole('button', { name: 'Switch to Unichain Sepolia' })).toBeTruthy();
    cleanup();
    connected(1301);
    await show(<WalletReadinessNotice />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('NotDeployed', () => {
  test('names the network, offers the live one and links to Network settings', async () => {
    const setChainId = vi.fn();
    const selectChain = vi.fn();
    const network = createTestNetwork({ chainId: 130, isReady: false, setChainId, selectChain });
    await show(<NotDeployed />, network);
    expect(screen.getByText(`${network.chainName} is not live yet.`)).toBeTruthy();
    expect(
      screen.getByText(
        'The contracts are tested and ready to deploy. Until then, everything works on the testnet.',
        { exact: false },
      ),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Network settings' }).getAttribute('href')).toBe(
      '/settings',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Use Unichain Sepolia' }));
    // The app's network only: the wallet is never asked to follow.
    expect(setChainId).toHaveBeenCalledWith(1301);
    expect(selectChain).not.toHaveBeenCalled();
  });

  test('no "Use" button when no other network has contracts', async () => {
    const network = createTestNetwork({
      chainId: 130,
      isReady: false,
      isChainDeployed: () => false,
    });
    await show(<NotDeployed />, network);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('link', { name: 'Network settings' })).toBeTruthy();
  });

  test('settingsLink={false} drops the link and keeps the way back to the live network', async () => {
    const setChainId = vi.fn();
    await show(
      <NotDeployed settingsLink={false} />,
      createTestNetwork({ chainId: 130, isReady: false, setChainId }),
    );
    expect(screen.getByText('Unichain Mainnet is not live yet.')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Use Unichain Sepolia' }));
    expect(setChainId).toHaveBeenCalledWith(1301);
  });

  test('settingsLink={false} with no other network: the notice alone, no empty action row', async () => {
    await show(
      <NotDeployed settingsLink={false} />,
      createTestNetwork({ chainId: 130, isReady: false, isChainDeployed: () => false }),
    );
    const lead = screen.getByText('Unichain Mainnet is not live yet.');
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    // The notice holds its sentences and nothing after them.
    const notice = lead.closest('div[class*="rounded"]');
    expect(notice?.textContent).toBe(
      'Unichain Mainnet is not live yet. The contracts are tested and ready to deploy. Until then, everything works on the testnet.',
    );
  });

  test('nothing on a network that has contracts', async () => {
    await show(<NotDeployed />, createTestNetwork({ isReady: true }));
    expect(screen.queryByText(/not live yet/)).toBeNull();
  });
});

describe('NetworkUnreachable', () => {
  test('the copy, the retry through the data layer, and the way to another node', async () => {
    let finish: () => void = () => undefined;
    mocks.refreshAll.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    await show(<NetworkUnreachable />);
    expect(screen.getByRole('heading', { level: 2, name: 'The line went quiet' })).toBeTruthy();
    expect(
      screen.getByText(
        'The node did not answer, so prices may be out of date. Your positions are safe on-chain.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Use another node' }).getAttribute('href')).toBe(
      '/settings',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(mocks.refreshAll).toHaveBeenCalledTimes(1);
    // Busy until the refetch is back; a second press does not start another.
    const busy = screen.getByRole('button', { name: 'Trying again' });
    fireEvent.click(busy);
    expect(mocks.refreshAll).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish();
    });
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  test('settingsLink={false} drops "Use another node" and keeps the retry', async () => {
    await show(<NetworkUnreachable settingsLink={false} />);
    expect(screen.getByRole('heading', { name: 'The line went quiet' })).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    });
    expect(mocks.refreshAll).toHaveBeenCalledTimes(1);
  });

  test('a custom retry replaces the refresh, and a failed one frees the button', async () => {
    const onRetry = vi.fn(() => Promise.reject(new Error('still down')));
    await show(<NetworkUnreachable onRetry={onRetry} level={3} />);
    expect(screen.getByRole('heading', { level: 3, name: 'The line went quiet' })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    });
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(mocks.refreshAll).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('Empty states', () => {
  test('NoPositions: the copy and both ways to start', async () => {
    await show(<NoPositions />);
    expect(screen.getByRole('heading', { name: 'Nothing on the leash yet' })).toBeTruthy();
    expect(
      screen.getByText('See how each strategy would have done, then open your first position.'),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Compare strategies' }).getAttribute('href')).toBe(
      '/compare',
    );
    expect(screen.getByRole('link', { name: 'Open a position' }).getAttribute('href')).toBe(
      '/deposit',
    );
  });

  test('EmptyView: title, sentence, actions and art by name', async () => {
    const { container } = render(
      <EmptyView
        art="offline"
        level={3}
        title="Nothing to compare yet"
        actions={<button type="button">Refresh</button>}
      >
        Swap once to record a price.
      </EmptyView>,
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Nothing to compare yet' })).toBeTruthy();
    expect(screen.getByText('Swap once to record a price.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeTruthy();
    expect(container.querySelectorAll('svg[aria-hidden="true"]').length).toBe(1);
  });

  test('EmptyView without art draws none', () => {
    const { container } = render(<EmptyView title="Nothing here" />);
    expect(container.querySelector('svg')).toBeNull();
  });
});

describe('Loading', () => {
  test('LoadingView says what is loading and hides its blocks from assistive tech', () => {
    const { container } = render(<LoadingView />);
    expect(screen.getByRole('status').textContent).toBe('Reading prices from the chain…');
    // The drawn block: three tiles, two lines, one panel.
    expect(container.querySelectorAll('.h-21').length).toBe(3);
    expect(container.querySelectorAll('.h-4').length).toBe(2);
    expect(container.querySelectorAll('.h-24').length).toBe(1);
    for (const block of container.querySelectorAll('.bg-sunken')) {
      expect(block.closest('[aria-hidden="true"]')).not.toBeNull();
    }
  });

  test('LoadingView takes its own label and shape', () => {
    const { container } = render(<LoadingView label="Reading your positions…" shape="cards" />);
    expect(screen.getByRole('status').textContent).toBe('Reading your positions…');
    expect(container.querySelectorAll('.h-24').length).toBe(2);
  });

  test('the blocks: stat row, list and cards', () => {
    const stats = render(<SkeletonStatRow count={4} />);
    expect(stats.container.querySelectorAll('.h-21').length).toBe(4);
    expect(stats.container.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
    cleanup();
    const list = render(<SkeletonList rows={5} />);
    expect(list.container.querySelectorAll('.h-4').length).toBe(5);
    cleanup();
    const cards = render(<SkeletonCards count={3} stats={2} />);
    expect(cards.container.querySelectorAll('.h-24').length).toBe(3);
    expect(cards.container.querySelectorAll('.h-21').length).toBe(6);
  });
});

const STEP_COPY: Record<string, { label: string; doneLabel: string }> = {
  approve0: { label: 'Approve LUSD', doneLabel: 'LUSD approved' },
  approve1: { label: 'Approve LETH', doneLabel: 'LETH approved' },
  deposit: { label: 'Open the position', doneLabel: 'Position opened' },
};

function step(
  id: keyof typeof STEP_COPY,
  status: TxStepState['status'],
  hash: TxStepState['hash'] = null,
): TxStepState {
  const copy = STEP_COPY[id] ?? { label: id, doneLabel: id };
  return { id, label: copy.label, doneLabel: copy.doneLabel, status, hash };
}

function run(overrides: Partial<TxState>): TxState {
  return { ...IDLE_TX, phase: 'running', scope: 'test', ...overrides };
}

const rowTexts = () =>
  within(screen.getByRole('list', { name: 'Transaction progress' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent);

const currentRows = () =>
  within(screen.getByRole('list', { name: 'Transaction progress' }))
    .getAllByRole('listitem')
    .filter((item) => item.getAttribute('aria-current') === 'step');

describe('TxProgress, for every phase of the runner', () => {
  test('idle: nothing', () => {
    const { container } = render(<TxProgress state={IDLE_TX} />);
    expect(container.firstChild).toBeNull();
    expect(txProgressRows(IDLE_TX)).toEqual([]);
    expect(txBusyLabel(IDLE_TX)).toBeNull();
  });

  test('pre-checks: every row waits and the status line says so', () => {
    const state = run({
      stage: 'checking',
      steps: [step('approve0', 'pending'), step('deposit', 'pending')],
    });
    render(<TxProgress state={state} />);
    expect(rowTexts()).toEqual([
      '1Approve LUSD',
      '2Open the position',
      '3Confirmed on-chain, about a second',
    ]);
    expect(currentRows()).toHaveLength(0);
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('Getting ready.');
    expect(status.className).not.toContain('sr-only');
    expect(txBusyLabel(state)).toBe('Getting ready');
  });

  test('switching: waits for the wallet to change network', () => {
    const state = run({ stage: 'switching', steps: [step('deposit', 'pending')] });
    render(<TxProgress state={state} />);
    expect(currentRows()).toHaveLength(0);
    expect(screen.getByRole('status').textContent).toBe(
      'Waiting for your wallet to switch network.',
    );
    expect(txBusyLabel(state)).toBe('Waiting for wallet');
  });

  test('deciding whether a step is needed: that row is in progress', () => {
    const state = run({
      stage: 'checking',
      activeIndex: 0,
      steps: [step('approve0', 'pending'), step('deposit', 'pending')],
    });
    render(<TxProgress state={state} />);
    expect(rowTexts()[0]).toBe('In progress: Approve LUSDGetting ready');
    expect(currentRows()).toHaveLength(1);
    expect(screen.getByRole('status').className).toContain('sr-only');
  });

  test('wallet: the drawn state, "Waiting for you"', () => {
    const state = run({
      stage: 'wallet',
      activeIndex: 1,
      steps: [step('approve0', 'done', HASH), step('deposit', 'wallet')],
    });
    render(
      <TxProgress
        state={state}
        explorerUrl={EXPLORER}
        walletLabels={{ deposit: 'Confirm the deposit in your wallet' }}
      />,
    );
    expect(rowTexts()).toEqual([
      'Done: LUSD approved',
      'In progress: Confirm the deposit in your walletWaiting for you',
      '3Confirmed on-chain, about a second',
    ]);
    expect(currentRows()).toHaveLength(1);
    // A confirmed step and a step still in the wallet have nothing to link to.
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe(
      'Open the position. Waiting for you in your wallet.',
    );
    expect(txBusyLabel(state)).toBe('Waiting for wallet');
  });

  test('confirming: sent, not done, with a link to the transaction', () => {
    const state = run({
      stage: 'confirming',
      activeIndex: 0,
      hash: HASH,
      hashes: [HASH],
      steps: [step('approve0', 'confirming', HASH), step('deposit', 'pending')],
    });
    render(<TxProgress state={state} explorerUrl={EXPLORER} />);
    // The label, not "LUSD approved": the receipt is not in yet.
    expect(rowTexts()[0]).toBe(
      'In progress: Approve LUSDSent, waiting for the network · View transaction',
    );
    expect(screen.queryByText('LUSD approved')).toBeNull();
    const link = screen.getByRole('link', { name: /View transaction: Approve LUSD/ });
    expect(link.getAttribute('href')).toBe(`${EXPLORER}/tx/${HASH}`);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(currentRows()).toHaveLength(1);
    expect(txBusyLabel(state)).toBe('Waiting for the network');
  });

  test('confirming on a network with no explorer: no link', () => {
    const state = run({
      stage: 'confirming',
      activeIndex: 0,
      steps: [step('deposit', 'confirming', HASH)],
    });
    render(<TxProgress state={state} explorerUrl="" />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(rowTexts()[0]).toBe('In progress: Open the positionSent, waiting for the network');
  });

  test('refreshing: every step is confirmed and the figures are being updated', () => {
    const state = run({
      stage: 'refreshing',
      activeIndex: -1,
      steps: [step('approve0', 'done', HASH), step('deposit', 'done', HASH)],
    });
    render(<TxProgress state={state} />);
    expect(rowTexts()).toEqual([
      'Done: LUSD approved',
      'Done: Position opened',
      'In progress: Confirmed on-chainUpdating the figures',
    ]);
    expect(currentRows()).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toBe('Confirmed. Updating the figures.');
    expect(txBusyLabel(state)).toBe('Updating the figures');
  });

  test('success: all done, nothing in progress, nothing announced twice', () => {
    const state = run({
      phase: 'success',
      stage: null,
      steps: [step('approve0', 'done', HASH), step('deposit', 'done', HASH)],
      successMessage: 'Position opened.',
    });
    render(<TxProgress state={state} />);
    expect(rowTexts()).toEqual([
      'Done: LUSD approved',
      'Done: Position opened',
      'Done: Confirmed on-chain',
    ]);
    expect(currentRows()).toHaveLength(0);
    expect(screen.getByRole('status').textContent).toBe('');
    expect(txBusyLabel(state)).toBeNull();
  });

  const REVERTED: PlainError = {
    kind: 'reverted',
    title: 'The transaction was reverted on-chain.',
    detail: null,
    code: null,
    raw: 'reverted',
  };
  const CANCELLED: PlainError = {
    kind: 'rejected',
    title: 'You cancelled in your wallet.',
    detail: 'Nothing was sent.',
    code: null,
    raw: 'User rejected the request.',
  };
  const stopped = (error: PlainError, steps: TxStepState[]): TxState =>
    run({ phase: 'error', stage: null, activeIndex: -1, error, steps });

  test('reverted: the finished step and the failed one, nothing that never started', () => {
    const state = stopped(REVERTED, [
      step('approve0', 'done', HASH),
      step('approve1', 'failed', HASH),
      step('deposit', 'pending'),
    ]);
    render(<TxProgress state={state} explorerUrl={EXPLORER} />);
    // Not "3 Open the position", and not "Confirmed on-chain, about a second" as still to come.
    expect(rowTexts()).toEqual([
      'Done: LUSD approved',
      'Failed: Approve LETHDid not go through · View transaction',
    ]);
    expect(screen.queryByText('Open the position')).toBeNull();
    expect(screen.queryByText(/Confirmed on-chain/)).toBeNull();
    // The reverted transaction was sent: it can be looked up.
    expect(
      screen.getByRole('link', { name: /View transaction: Approve LETH/ }).getAttribute('href'),
    ).toBe(`${EXPLORER}/tx/${HASH}`);
    // Every row has the same badge size, so the failed row's text lines up with the others.
    const badges = within(screen.getByRole('list', { name: 'Transaction progress' }))
      .getAllByRole('listitem')
      .map((item) => item.firstElementChild?.className.includes('size-7'));
    expect(badges).toEqual([true, true]);
    expect(currentRows()).toHaveLength(0);
    expect(screen.getByRole('status').textContent).toBe('');
    expect(txBusyLabel(state)).toBeNull();
  });

  test('cancelled in the wallet on the first step: that step alone', () => {
    const state = stopped(CANCELLED, [
      step('approve0', 'failed'),
      step('approve1', 'pending'),
      step('deposit', 'pending'),
    ]);
    render(<TxProgress state={state} explorerUrl={EXPLORER} />);
    expect(rowTexts()).toEqual(['Failed: Approve LUSDDid not go through']);
    // The primitive's failed state: the red cross badge, and its words once, not twice.
    const row = within(screen.getByRole('list', { name: 'Transaction progress' })).getByRole(
      'listitem',
    );
    expect(row.firstElementChild?.className).toContain('bg-negative');
    expect(row.textContent?.match(/Did not go through/g)).toHaveLength(1);
    // Nothing was sent, so there is nothing to link to.
    expect(screen.queryByRole('link')).toBeNull();
    expect(currentRows()).toHaveLength(0);
  });

  test('cancelled on a later step: skipped steps stay out and the numbering follows', () => {
    const state = stopped(CANCELLED, [
      step('approve0', 'skipped'),
      step('approve1', 'done', HASH),
      step('deposit', 'failed'),
    ]);
    expect(txProgressRows(state).map((row) => [row.n, row.state, row.text, row.sub])).toEqual([
      [1, 'done', 'LETH approved', null],
      [2, 'failed', 'Open the position', 'Did not go through'],
    ]);
  });

  test('a stopped run has no closing row, whatever the screen asked for', () => {
    const state = stopped(REVERTED, [step('deposit', 'failed', HASH)]);
    for (const options of [{}, { finalRow: true }, { finalLabel: 'Confirmed on-chain' }]) {
      expect(txProgressRows(state, options).map((row) => row.key)).toEqual(['deposit']);
    }
  });

  test('stopped before the first step (no wallet, wrong network, no contracts): nothing', () => {
    const wrongNetwork: PlainError = {
      kind: 'wrong-network',
      title: 'Your wallet is on chain 1.',
      detail: null,
      code: null,
      raw: 'wrong network',
    };
    const state = stopped(wrongNetwork, [step('approve0', 'pending'), step('deposit', 'pending')]);
    expect(txProgressRows(state)).toEqual([]);
    const { container } = render(<TxProgress state={state} />);
    // No list of steps that "wait": `TxError` next to the action says what stopped the run.
    expect(container.firstChild).toBeNull();
  });

  test('a run with nothing to list yet still says where it is', () => {
    render(<TxProgress state={run({ stage: 'switching', steps: [] })} finalRow={false} />);
    expect(screen.getByRole('status').textContent).toBe(
      'Waiting for your wallet to switch network.',
    );
  });

  test('skipped steps are left out and the rows are numbered as shown', () => {
    const state = run({
      stage: 'wallet',
      activeIndex: 2,
      steps: [step('approve0', 'skipped'), step('approve1', 'skipped'), step('deposit', 'wallet')],
    });
    expect(txProgressRows(state).map((row) => [row.n, row.state, row.text])).toEqual([
      [1, 'active', 'Open the position'],
      [2, 'pending', 'Confirmed on-chain, about a second'],
    ]);
    expect(txProgressRows(state, { finalRow: false })).toHaveLength(1);
    expect(
      txProgressRows(state, { walletLabels: { deposit: 'Confirm the deposit in your wallet' } })[0]
        ?.text,
    ).toBe('Confirm the deposit in your wallet');
    expect(txProgressRows(state, { finalLabel: 'Confirmed on-chain' }).at(-1)?.text).toBe(
      'Confirmed on-chain',
    );
  });

  test('announce={false} leaves the live region to the screen', () => {
    render(<TxProgress state={run({ stage: 'checking', steps: [] })} announce={false} />);
    expect(screen.queryByRole('status')).toBeNull();
  });

  test('ClosedBlockWait: the standing state of a pool with no closed block', () => {
    render(<ClosedBlockWait detail />);
    expect(screen.getByText('Waiting for a closed block')).toBeTruthy();
    expect(
      screen.getByText('No closed block to read yet. Swap once more, then try again.'),
    ).toBeTruthy();
  });
});

describe('TxSuccess', () => {
  test('strong: what happened, the next step and the transaction', async () => {
    await show(
      <TxSuccess
        tone="strong"
        title="Position opened."
        hash={HASH}
        explorerUrl={EXPLORER}
        action={<a href="/positions">View position</a>}
      >
        Automatic moves are on.
      </TxSuccess>,
    );
    const notice = screen.getByRole('status');
    expect(notice.textContent).toContain('Position opened. Automatic moves are on.');
    expect(notice.className).toContain('bg-lime');
    expect(within(notice).getByRole('link', { name: 'View position' })).toBeTruthy();
    const link = within(notice).getByRole('link', { name: /View transaction/ });
    expect(link.getAttribute('href')).toBe(`${EXPLORER}/tx/${HASH}`);
    expect(link.getAttribute('rel')).toBe('noreferrer');
  });

  test('routine: soft green, and no link without an explorer', () => {
    const onDismiss = vi.fn();
    render(
      <TxSuccess title="Swap confirmed." hash={HASH} explorerUrl={undefined} onDismiss={onDismiss}>
        Prices, comparisons and positions are up to date.
      </TxSuccess>,
    );
    const notice = screen.getByRole('status');
    expect(notice.className).toContain('bg-positive-soft');
    expect(notice.textContent).toContain(
      'Swap confirmed. Prices, comparisons and positions are up to date.',
    );
    expect(screen.queryByRole('link')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss message' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe('ErrorNotice', () => {
  test('a cancelled prompt is told calmly', () => {
    render(<ErrorNotice error={new Error('User rejected the request.')} />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe(
      'You cancelled in your wallet. Nothing was sent.',
    );
  });

  test.each([
    [
      'RateLimited',
      'Daily move limit reached.',
      'The count resets at 00:00 UTC. A position set to 0 moves a day stays paused until that limit is raised.',
    ],
    [
      'TwapDeviationExceeded',
      'Price is too far from its average.',
      'The move waits until the spike settles.',
    ],
    ['NoClosedBlock', 'No closed block to read yet.', 'Swap once more, then try again.'],
    ['NothingToDo', 'Nothing to do.', 'The strategy is happy with the current range.'],
  ])('%s: plain words first, the contract term in mono underneath', (code, title, detail) => {
    render(<ErrorNotice error={new Error(`execution reverted: ${code}`)} />);
    const alert = screen.getByRole('alert');
    expect(within(alert).getByText(title)).toBeTruthy();
    expect(within(alert).getByText(detail)).toBeTruthy();
    const term = within(alert).getByText(code);
    expect(term.className).toContain('font-mono');
  });

  test('a node that does not answer, and anything unknown', () => {
    render(<ErrorNotice error={new Error('Failed to fetch')} />);
    expect(screen.getByRole('alert').textContent).toContain('Cannot reach the network.');
    cleanup();
    render(<ErrorNotice error={new Error('Something odd happened')} />);
    expect(screen.getByRole('alert').textContent).toContain(
      'That did not work. Something odd happened',
    );
  });

  test('the retry slot and dismiss', () => {
    const retry = vi.fn();
    const onDismiss = vi.fn();
    render(
      <ErrorNotice
        error={new Error('Failed to fetch')}
        onDismiss={onDismiss}
        retry={
          <button type="button" onClick={retry}>
            Try again
          </button>
        }
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss message' }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  test('row: the ruled line of the list, not announced', () => {
    const { container } = render(
      <ErrorNotice variant="row" error={new Error('execution reverted: RateLimited')} />,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(container.textContent).toBe(
      'Daily move limit reached. The count resets at 00:00 UTC. A position set to 0 moves a day stays paused until that limit is raised.RateLimited',
    );
    expect(container.firstElementChild?.className).toContain('border-t');
  });
});

describe('TxError', () => {
  const plain = (kind: PlainError['kind'], title: string): PlainError => ({
    kind,
    title,
    detail: 'The way out.',
    code: null,
    raw: title,
  });

  test('nothing without an error', async () => {
    await show(<TxError error={null} />);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('wrong network: offers the switch to the app chain', async () => {
    const wallet = connected(1);
    await show(<TxError error={plain('wrong-network', 'Your wallet is on chain 1.')} />);
    expect(screen.getByRole('alert').textContent).toContain('Your wallet is on chain 1.');
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Unichain Sepolia' }));
    expect(wallet.switchChain).toHaveBeenCalledWith(1301);
  });

  test('no wallet: offers to connect', async () => {
    const wallet = setWallet({ status: 'disconnected' });
    await show(<TxError error={plain('not-connected', 'Connect a wallet first.')} />);
    fireEvent.click(screen.getByRole('button', { name: 'Connect wallet' }));
    expect(wallet.connect).toHaveBeenCalledTimes(1);
  });

  test('no wallet and connecting is impossible: no dead button', async () => {
    setWallet({ status: 'unavailable', unavailableCode: 'no-browser-wallet' });
    await show(<TxError error={plain('not-connected', 'Connect a wallet first.')} />);
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  test('network without contracts, or a silent node: Network settings', async () => {
    await show(<TxError error={plain('not-ready', 'Unichain Mainnet is not live yet.')} />);
    expect(screen.getByRole('link', { name: 'Network settings' }).getAttribute('href')).toBe(
      '/settings',
    );
    cleanup();
    await show(<TxError error={plain('network', 'Cannot reach the network.')} />);
    expect(screen.getByRole('link', { name: 'Network settings' })).toBeTruthy();
  });

  test('a contract error: the term, the retry slot and dismiss', async () => {
    const retry = vi.fn();
    const reset = vi.fn();
    await show(
      <TxError
        error={{
          kind: 'contract',
          title: 'Daily move limit reached.',
          detail:
            'The count resets at 00:00 UTC. A position set to 0 moves a day stays paused until that limit is raised.',
          code: 'RateLimited',
          raw: 'RateLimited: …',
        }}
        onDismiss={reset}
        retry={
          <button type="button" onClick={retry}>
            Try again
          </button>
        }
      />,
    );
    const alert = screen.getByRole('alert');
    expect(within(alert).getByText('RateLimited')).toBeTruthy();
    expect(within(alert).queryByRole('link')).toBeNull();
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    fireEvent.click(within(alert).getByRole('button', { name: 'Dismiss message' }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(reset).toHaveBeenCalledTimes(1);
  });

  test('a cancelled run is not an alert', async () => {
    await show(
      <TxError
        error={{
          kind: 'rejected',
          title: 'You cancelled in your wallet.',
          detail: 'Nothing was sent.',
          code: null,
          raw: 'Transaction cancelled in wallet.',
        }}
      />,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe(
      'You cancelled in your wallet. Nothing was sent.',
    );
  });
});
