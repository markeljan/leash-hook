import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { parseUnits, zeroAddress } from 'viem';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  IDLE_TX,
  type RunTransactionOptions,
  type TransactionHandle,
  type TxResult,
  type TxState,
  type TxStepState,
} from '../../data';
import { createTestNetwork, TestProviders } from '../../data/testing/testNetwork';
import { DEPLOYMENTS, type DeploymentManifest } from '../../generated/deployments';
import type { NetworkContextValue } from '../../hooks/useNetwork';
import { displayTick, displayTickPrice, displayTokenAmount } from '../../lib/display';
import { formatUsd } from '../../lib/usd';
import { TestnetPage } from '../../pages/Testnet';
import { resetLeashStore } from '../../state';
import type { Wallet } from '../../wallet';

type Channel = 'swap' | 'faucet';

const mocks = vi.hoisted(() => ({
  wallet: null as unknown,
  telemetry: null as unknown,
  balances: null as unknown,
  tx: {} as Record<string, unknown>,
}));

vi.mock('../../wallet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../wallet')>()),
  useWallet: () => mocks.wallet,
}));

// useTokenPrices reads the pool tick through the module itself, not the '../../data' barrel.
vi.mock('../../data/useTelemetry', () => ({
  useTelemetry: () => mocks.telemetry,
}));

vi.mock('../../data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data')>()),
  useTelemetry: () => mocks.telemetry,
  useTokenBalances: () => mocks.balances,
  useTransaction: (channel: string) => mocks.tx[channel],
}));

const MANIFEST = DEPLOYMENTS[1301];
const S0 = MANIFEST.demoPool.token0Symbol;
const S1 = MANIFEST.demoPool.token1Symbol;
const ADDRESS = '0x00000000000000000000000000000000000000A1';
const HASH = `0x${'1'.repeat(64)}` as const;
const wei = (text: string) => parseUnits(text, 18);
const ZERO = 0n;
const QUICK_LABEL = 'Tap a target to swap';
/** The tick every test starts at (see beforeEach). */
const POOL_TICK = 60;
/** USD per LETH (token 1) from the pool: LUSD (token 0) is $1 and 1.0001^tick is token 1 per token 0. */
const lethUsdAt = (tick: number) => 1 / 1.0001 ** tick;

/** The line under the form saying which token a push in one direction spends. */
function spendLine(direction: 'up' | 'down', symbol: string) {
  const text = `Price ${direction} spends ${symbol}`;
  return screen.getByText(
    (_, element) => element?.tagName === 'SPAN' && element.textContent === text,
  );
}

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
    writeContract: vi.fn() as unknown as Wallet['writeContract'],
    retry: vi.fn<Wallet['retry']>(),
    clearError: vi.fn<Wallet['clearError']>(),
    ...overrides,
  };
  mocks.wallet = wallet;
  return wallet;
}

function connected(chainId = 1301): Wallet {
  return setWallet({
    status: 'connected',
    isConnected: true,
    address: ADDRESS,
    chainId,
    connectorName: 'Browser wallet',
  });
}

function setTx(channel: Channel, state: TxState = IDLE_TX) {
  const handle = {
    state,
    isRunning: state.phase === 'running',
    run: vi.fn<(options: RunTransactionOptions) => Promise<TxResult>>(async () => ({
      ok: false,
      error: { kind: 'other', title: 'stub', detail: null, code: null, raw: 'stub' },
    })),
    reset: vi.fn<() => void>(),
  } satisfies TransactionHandle;
  mocks.tx[channel] = handle;
  return handle;
}

function swapStepsState(statuses: TxStepState['status'][]): TxStepState[] {
  const rows = [
    { id: 'top-up', label: `Top up ${S1}`, doneLabel: `${S1} topped up` },
    { id: 'approve', label: `Approve ${S1}`, doneLabel: `${S1} approved` },
    { id: 'swap', label: 'Swap to tick +310', doneLabel: 'Swap confirmed' },
  ];
  return rows.map((row, index) => ({
    ...row,
    status: statuses[index] ?? 'pending',
    hash: statuses[index] === 'done' ? HASH : null,
  }));
}

function observation(index: number, tick: number) {
  return { timestamp: 1_700_000_000 + index, tick, feeGrowth0X64: ZERO, feeGrowth1X64: ZERO };
}

function setTelemetry(latestTick: number | null, extra: Record<string, unknown> = {}) {
  mocks.telemetry = {
    data: {
      observations: latestTick === null ? [] : [observation(0, 0), observation(1, latestTick)],
      latestTick,
      twapTick: latestTick,
      hasTwap: latestTick !== null,
      observationCount: latestTick === null ? 0 : 2,
      autoQueueLength: 0,
      nextId: 4n,
    },
    isError: false,
    isFetching: false,
    ...extra,
  };
}

function setBalances(data: unknown, extra: Record<string, unknown> = {}) {
  mocks.balances = {
    data,
    error: null,
    isError: false,
    isLoading: false,
    refetch: vi.fn(async () => undefined),
    ...extra,
  };
}

/** The page inside the providers and a router that knows the paths its links point at. */
async function show(
  network: NetworkContextValue = createTestNetwork(),
  ethUsd: number | null = 2000,
) {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const routeTree = rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: '/testnet', component: TestnetPage }),
    ...['/', '/compare', '/deposit', '/positions', '/settings'].map((path) =>
      createRoute({ getParentRoute: () => rootRoute, path, component: () => null }),
    ),
  ]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/testnet'] }),
  });
  render(
    <TestProviders network={network} ethUsd={ethUsd ?? undefined}>
      <RouterProvider router={router as never} />
    </TestProviders>,
  );
  await screen.findByRole('heading', { level: 1, name: 'Testnet tools' });
}

const quickTargets = () =>
  within(screen.getByRole('group', { name: QUICK_LABEL })).getAllByRole('button');
const targetInput = () => screen.getByLabelText('Or type a target tick') as HTMLInputElement;
const ceilingInput = () => screen.getByLabelText('Spend at most') as HTMLInputElement;
const swapCard = () => within(screen.getByRole('region', { name: 'Move the price' }));
const faucetCard = () => within(screen.getByRole('region', { name: 'Get demo tokens' }));
const headings = () =>
  screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);

beforeEach(() => {
  resetLeashStore();
  connected();
  setTx('swap');
  setTx('faucet');
  setTelemetry(POOL_TICK);
  setBalances({ bal0: wei('750'), bal1: wei('12.5'), allow0: ZERO, allow1: ZERO });
});

afterEach(() => {
  cleanup();
});

describe('Testnet tools: loaded', () => {
  test('the sections, in order, with the live price', async () => {
    await show();
    expect(headings()).toEqual([
      'Move the price',
      'Price history',
      'Get demo tokens',
      'See a rebalance happen',
    ]);
    expect(swapCard().getByText(`tick ${displayTick(60)} · ${displayTickPrice(60)}`)).toBeTruthy();
    expect(swapCard().getByText('Price now')).toBeTruthy();
    // The same chart as on Overview, read-only.
    expect(screen.getByRole('region', { name: 'Price history' })).toBeTruthy();
  });

  test('five quick targets with their prices, arrows relative to the price now', async () => {
    await show();
    // What each tile is called (ChoiceCard `ariaLabel`), and what it shows.
    expect(quickTargets().map((button) => button.getAttribute('aria-label'))).toEqual([
      `Push the price down to tick ${displayTick(-310)}, price ${displayTickPrice(-310)}`,
      `Push the price down to tick ${displayTick(-130)}, price ${displayTickPrice(-130)}`,
      `Push the price down to tick ${displayTick(0)}, price ${displayTickPrice(0)}`,
      `Push the price up to tick ${displayTick(130)}, price ${displayTickPrice(130)}`,
      `Push the price up to tick ${displayTick(310)}, price ${displayTickPrice(310)}`,
    ]);
    expect(quickTargets().map((button) => button.textContent)).toEqual(
      [-310, -130, 0, 130, 310].map((tick) => `${displayTick(tick)}${displayTickPrice(tick)}`),
    );
    // The default target, +310, is the selected one.
    expect(quickTargets().map((button) => button.getAttribute('aria-pressed'))).toEqual([
      'false',
      'false',
      'false',
      'false',
      'true',
    ]);
    expect(quickTargets().every((button) => !(button as HTMLButtonElement).disabled)).toBe(true);
  });

  test('the target the pool is already at cannot be pressed, and says so', async () => {
    setTelemetry(130);
    await show();
    const [, , zero, same, up] = quickTargets() as HTMLButtonElement[];
    expect(same?.disabled).toBe(true);
    // ChoiceCard `disabledReason`: the words replace the price and describe the button.
    expect(same?.getAttribute('aria-label')).toBe(`Tick ${displayTick(130)}`);
    expect(same?.textContent).toBe(`${displayTick(130)}Price now`);
    const reasonId = same?.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(reasonId)?.textContent).toBe('Price now');
    expect(zero?.disabled).toBe(false);
    expect(zero?.getAttribute('aria-label')).toContain('Push the price down');
    expect(zero?.getAttribute('aria-describedby')).toBeNull();
    expect(up?.getAttribute('aria-label')).toContain('Push the price up');
  });

  test('the form starts at +310 with a 500000 ceiling in the token the swap spends', async () => {
    await show();
    expect(targetInput().value).toBe('310');
    expect(targetInput().type).toBe('number');
    expect(targetInput().step).toBe('10');
    expect(targetInput().min).toBe('-887272');
    expect(targetInput().max).toBe('887272');
    expect(ceilingInput().value).toBe('500000');
    expect(ceilingInput().inputMode).toBe('decimal');
    expect(screen.getByText(`Price ${displayTickPrice(310)} ${S1} per ${S0}`)).toBeTruthy();
    expect(screen.getByText('A ceiling. The swap stops at the target.')).toBeTruthy();
    // Up: token 1 is spent.
    expect(spendLine('up', S1)).toBeTruthy();
    expect(spendLine('down', S0)).toBeTruthy();
    expect(screen.getByText('Mints tokens first if you are short.')).toBeTruthy();
    expect(screen.getByText(`Mints ${S1} if short.`)).toBeTruthy();
    expect(screen.getByRole('button', { name: `Swap to tick ${displayTick(310)}` })).toBeTruthy();
    expect(screen.getByText('Up to 3 wallet confirmations.')).toBeTruthy();
    // The ceiling in USD at the pool price of LETH (not the ETH price, seeded at $2,000 here).
    expect(screen.getByText(`Up to ${formatUsd(500_000 * lethUsdAt(POOL_TICK))}`)).toBeTruthy();
    expect(screen.getByText('Up to $497,009')).toBeTruthy();
    fireEvent.change(ceilingInput(), { target: { value: '1000' } });
    const expected = formatUsd(1000 * lethUsdAt(POOL_TICK));
    expect(expected).toBe('$994.02');
    expect(screen.getByText(`Up to ${expected}`)).toBeTruthy();
    expect(screen.queryByText('Up to $2,000,000')).toBeNull();
    fireEvent.change(ceilingInput(), { target: { value: 'abc' } });
    expect(screen.queryByText(/^Up to \$/)).toBeNull();
  });

  test('the ceiling in USD follows the pool price, and LUSD stays at $1', async () => {
    setTelemetry(-6932); // 1.0001^-6932 is about 0.5 LETH per LUSD: LETH at about $2.
    await show();
    fireEvent.change(ceilingInput(), { target: { value: '100' } });
    expect(screen.getByText(`Up to ${formatUsd(100 * lethUsdAt(-6932))}`)).toBeTruthy();
    expect(screen.getByText('Up to $200.00')).toBeTruthy();
    // Down spends LUSD: one dollar each, whatever the pool says.
    fireEvent.change(targetInput(), { target: { value: '-7000' } });
    expect(spendLine('down', S0)).toBeTruthy();
    expect(screen.getByText('Up to $100.00')).toBeTruthy();
  });

  test('no pool price: the ceiling in LETH has no USD figure, even with an ETH price', async () => {
    setTelemetry(null);
    await show(undefined, 2000);
    fireEvent.change(ceilingInput(), { target: { value: '0.5' } });
    expect(screen.queryByText(/^Up to \$/)).toBeNull();
  });

  test('a target below the price now spends token 0', async () => {
    await show();
    fireEvent.change(targetInput(), { target: { value: '-130' } });
    expect(spendLine('down', S0)).toBeTruthy();
    expect(spendLine('up', S1)).toBeTruthy();
    expect(screen.getByText(`Mints ${S0} if short.`)).toBeTruthy();
    expect(screen.getByText(`Price ${displayTickPrice(-130)} ${S1} per ${S0}`)).toBeTruthy();
    expect(screen.getByRole('button', { name: `Swap to tick ${displayTick(-130)}` })).toBeTruthy();
    // The quick target that equals the typed one is the selected one.
    expect(quickTargets()[1]?.getAttribute('aria-pressed')).toBe('true');
  });

  test('the four things one swap does', async () => {
    await show();
    const list = within(screen.getByRole('list', { name: 'What one swap does' }));
    expect(list.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      `1Top upMints ${S1} if short.`,
      '2ApproveOnce only.',
      '3SwapTo your target tick.',
      '4The hook runsRecords the price, moves positions.',
    ]);
  });

  test('the two-block tip, with the way to My positions', async () => {
    await show();
    const tip = within(screen.getByRole('region', { name: 'See a rebalance happen' }));
    expect(tip.getByText('Block 1')).toBeTruthy();
    expect(tip.getByText('Swap. The price is recorded.')).toBeTruthy();
    expect(tip.getByText('Block 2')).toBeTruthy();
    expect(tip.getByText('Swap again. Autopilot positions move.')).toBeTruthy();
    expect(
      tip.getByText('Strategies only read closed blocks, so it takes two swaps in two blocks.'),
    ).toBeTruthy();
    expect(tip.getByRole('link', { name: 'Open My positions' }).getAttribute('href')).toBe(
      '/positions',
    );
  });
});

describe('Testnet tools: sending a swap', () => {
  test('one tap on a quick target sets it and sends the swap', async () => {
    const tx = setTx('swap');
    await show();
    fireEvent.click(quickTargets()[1] as HTMLElement);

    expect(targetInput().value).toBe('-130');
    expect(tx.run).toHaveBeenCalledTimes(1);
    const options = tx.run.mock.calls[0]?.[0];
    expect(options?.key).toBe('swap--130');
    expect(options?.steps.map((step) => step.id)).toEqual(['top-up', 'approve', 'swap']);
    // Down from +60: token 0 is the one topped up.
    expect(options?.steps[0]?.label).toBe(`Top up ${S0}`);
    expect(options?.successMessage).toBe(
      `Swap confirmed. The pool was pushed toward tick ${displayTick(-130)}.`,
    );
    // Everything is asked again afterwards (the default).
    expect(options?.invalidate).toBeUndefined();
  });

  test('the main button sends the typed target', async () => {
    const tx = setTx('swap');
    await show();
    fireEvent.change(targetInput(), { target: { value: '200' } });
    fireEvent.change(ceilingInput(), { target: { value: ' 25 ' } });
    fireEvent.click(screen.getByRole('button', { name: `Swap to tick ${displayTick(200)}` }));

    expect(tx.run).toHaveBeenCalledTimes(1);
    const options = tx.run.mock.calls[0]?.[0];
    expect(options?.key).toBe('swap-200');
    expect(options?.steps.map((step) => step.label)).toEqual([
      `Top up ${S1}`,
      `Approve ${S1}`,
      `Swap to tick ${displayTick(200)}`,
    ]);
  });

  test('stays enabled with no wallet, next to the connect prompt', async () => {
    setWallet();
    const tx = setTx('swap');
    await show();
    expect(swapCard().getByText('No wallet connected.')).toBeTruthy();
    const button = screen.getByRole('button', { name: `Swap to tick ${displayTick(310)}` });
    expect((button as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(button);
    // The runner answers a missing wallet.
    expect(tx.run).toHaveBeenCalledTimes(1);
  });

  test('stays enabled on a wrong network, next to the switch notice', async () => {
    connected(130);
    const tx = setTx('swap');
    await show();
    expect(swapCard().getByText('Your wallet is on chain 130.')).toBeTruthy();
    fireEvent.click(quickTargets()[0] as HTMLElement);
    expect(tx.run).toHaveBeenCalledTimes(1);
  });

  test('held back while the wallet is still loading', async () => {
    setWallet({ status: 'loading' });
    await show();
    const button = screen.getByRole('button', { name: `Swap to tick ${displayTick(310)}` });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(quickTargets().every((tile) => (tile as HTMLButtonElement).disabled)).toBe(true);
  });
});

describe('Testnet tools: the form refuses with the old sentences', () => {
  test('a target that is not a whole tick', async () => {
    const tx = setTx('swap');
    await show();
    fireEvent.change(targetInput(), { target: { value: '1.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Swap to target tick' }));

    expect(
      screen.getByText('Target tick must be an integer between -887272 and 887272.'),
    ).toBeTruthy();
    expect(targetInput().getAttribute('aria-invalid')).toBe('true');
    expect(tx.run).not.toHaveBeenCalled();
    // A refused attempt clears the previous result, as before.
    expect(tx.reset).toHaveBeenCalled();

    // Editing clears the message.
    fireEvent.change(targetInput(), { target: { value: '15' } });
    expect(
      screen.queryByText('Target tick must be an integer between -887272 and 887272.'),
    ).toBeNull();
  });

  test('a blank target is refused, not read as tick 0', async () => {
    const tx = setTx('swap');
    await show();
    fireEvent.change(targetInput(), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Swap to target tick' }));
    expect(
      screen.getByText('Target tick must be an integer between -887272 and 887272.'),
    ).toBeTruthy();
    expect(tx.run).not.toHaveBeenCalled();
  });

  test('the pool is already at the typed target', async () => {
    const tx = setTx('swap');
    await show();
    fireEvent.change(targetInput(), { target: { value: '60' } });
    fireEvent.click(screen.getByRole('button', { name: `Swap to tick ${displayTick(60)}` }));
    expect(
      screen.getByText('Pool is already at tick +60. Choose a different target tick.'),
    ).toBeTruthy();
    expect(tx.run).not.toHaveBeenCalled();
  });

  test('a ceiling that is not a positive amount', async () => {
    const tx = setTx('swap');
    await show();
    fireEvent.change(ceilingInput(), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: `Swap to tick ${displayTick(310)}` }));
    expect(screen.getByText('Enter a positive amount to spend.')).toBeTruthy();
    expect(ceilingInput().getAttribute('aria-invalid')).toBe('true');
    expect(tx.run).not.toHaveBeenCalled();
  });

  test('a blank ceiling means 500000 and is sent', async () => {
    const tx = setTx('swap');
    await show();
    fireEvent.change(ceilingInput(), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: `Swap to tick ${displayTick(310)}` }));
    expect(tx.run).toHaveBeenCalledTimes(1);
  });
});

describe('Testnet tools: a swap in progress, done, failed', () => {
  test('waiting in the wallet: steps, busy button, quick targets held', async () => {
    setTx('swap', {
      ...IDLE_TX,
      phase: 'running',
      stage: 'wallet',
      key: 'swap-310',
      steps: swapStepsState(['skipped', 'done', 'wallet']),
      activeIndex: 2,
    });
    await show();
    const progress = within(screen.getByRole('list', { name: 'Transaction progress' }));
    expect(progress.getByText(`${S1} approved`)).toBeTruthy();
    expect(progress.getByText('Confirm the swap in your wallet')).toBeTruthy();
    expect(progress.getByText('Waiting for you')).toBeTruthy();
    // A skipped top-up has no row.
    expect(progress.queryByText(`Top up ${S1}`)).toBeNull();
    // The run's own steps take the place of the four-step explainer.
    expect(screen.queryByRole('list', { name: 'What one swap does' })).toBeNull();

    const button = swapCard().getByRole('button', { name: /Waiting for wallet/ });
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(quickTargets().every((tile) => (tile as HTMLButtonElement).disabled)).toBe(true);
  });

  test('confirmed, figures refreshing: still busy, and says so', async () => {
    setTx('swap', {
      ...IDLE_TX,
      phase: 'running',
      stage: 'refreshing',
      key: 'swap-310',
      steps: swapStepsState(['done', 'done', 'done']),
      activeIndex: -1,
      hash: HASH,
      hashes: [HASH],
    });
    await show();
    expect(swapCard().getByRole('button', { name: /Updating the figures/ })).toBeTruthy();
    const progress = within(screen.getByRole('list', { name: 'Transaction progress' }));
    expect(progress.getByText('Swap confirmed')).toBeTruthy();
    expect(progress.getByText('Updating the figures')).toBeTruthy();
  });

  test('success: the sentence, the explorer link, and dismiss', async () => {
    const tx = setTx('swap', {
      ...IDLE_TX,
      phase: 'success',
      key: 'swap-310',
      steps: swapStepsState(['done', 'done', 'done']),
      hash: HASH,
      hashes: [HASH],
      successMessage: 'Swap confirmed. The pool was pushed toward tick +310.',
    });
    await show();
    expect(
      swapCard().getByText('Swap confirmed. The pool was pushed toward tick +310.'),
    ).toBeTruthy();
    expect(
      swapCard()
        .getByRole('link', { name: /View transaction/ })
        .getAttribute('href'),
    ).toContain(HASH);
    expect(screen.queryByRole('list', { name: 'Transaction progress' })).toBeNull();
    fireEvent.click(swapCard().getByRole('button', { name: 'Dismiss message' }));
    expect(tx.reset).toHaveBeenCalledTimes(1);
  });

  test('failure: plain words, the contract term, and "Try again" sends the same target', async () => {
    const tx = setTx('swap', {
      ...IDLE_TX,
      phase: 'error',
      key: 'swap-310',
      steps: swapStepsState(['done', 'done', 'failed']),
      error: {
        kind: 'contract',
        title: 'The contract refused that.',
        detail: 'Nothing was changed.',
        code: 'InvalidAmount',
        raw: 'InvalidAmount()',
      },
    });
    await show();
    expect(swapCard().getByText('The contract refused that.')).toBeTruthy();
    expect(swapCard().getByText('InvalidAmount')).toBeTruthy();
    fireEvent.click(swapCard().getByRole('button', { name: 'Try again' }));
    expect(tx.run).toHaveBeenCalledTimes(1);
    expect(tx.run.mock.calls[0]?.[0].key).toBe('swap-310');
  });
});

describe('Testnet tools: get demo tokens', () => {
  test('balances from the wallet, two decimals', async () => {
    await show();
    expect(faucetCard().getByText(`Your ${S0}`)).toBeTruthy();
    expect(faucetCard().getByText(`Your ${S1}`)).toBeTruthy();
    expect(faucetCard().getByText(displayTokenAmount(wei('750'), { digits: 2 }))).toBeTruthy();
    expect(faucetCard().getByText(displayTokenAmount(wei('12.5'), { digits: 2 }))).toBeTruthy();
    expect(faucetCard().getByText('Free')).toBeTruthy();
    expect(faucetCard().getByText('Two wallet confirmations.')).toBeTruthy();
    // LUSD at $1 and LETH at the pool price: 750 LUSD, 12.5 LETH, and 1,000 of each minted.
    // The seeded $2,000 ETH price does not price LETH.
    expect(faucetCard().getByText('$750.00')).toBeTruthy();
    const leth = formatUsd(12.5 * lethUsdAt(POOL_TICK));
    expect(leth).toBe('$12.43');
    expect(faucetCard().getByText(leth)).toBeTruthy();
    expect(faucetCard().queryByText('$25,000')).toBeNull();
    const mint = formatUsd(1000 + 1000 * lethUsdAt(POOL_TICK));
    expect(mint).toBe('$1,994.02');
    expect(faucetCard().getByText(new RegExp(`Worth \\${mint}`))).toBeTruthy();
  });

  test('at tick 0 the two tokens are worth the same', async () => {
    setTelemetry(0);
    await show();
    expect(faucetCard().getByText('$750.00')).toBeTruthy();
    expect(faucetCard().getByText('$12.50')).toBeTruthy();
    expect(faucetCard().getByText(/Worth \$2,000.00/)).toBeTruthy();
  });

  test('no pool price: only the dollar token keeps a USD figure', async () => {
    setTelemetry(null);
    await show(undefined, 2000);
    expect(faucetCard().getByText('Two wallet confirmations.')).toBeTruthy();
    expect(faucetCard().getByText('$750.00')).toBeTruthy();
    expect(faucetCard().queryByText('$25,000')).toBeNull();
    expect(faucetCard().queryByText(/Worth/)).toBeNull();
  });

  test('no ETH price: LETH is still priced by the pool', async () => {
    await show(undefined, null);
    expect(faucetCard().getByText('$750.00')).toBeTruthy();
    expect(faucetCard().getByText(formatUsd(12.5 * lethUsdAt(POOL_TICK)))).toBeTruthy();
    expect(faucetCard().getByText(/Worth \$1,994.02/)).toBeTruthy();
  });

  test('mints both tokens and only asks for balances again', async () => {
    const tx = setTx('faucet');
    await show();
    fireEvent.click(faucetCard().getByRole('button', { name: 'Mint 1,000 of each' }));

    expect(tx.run).toHaveBeenCalledTimes(1);
    const options = tx.run.mock.calls[0]?.[0];
    expect(options?.invalidate).toBe('balances');
    expect(options?.key).toBe('faucet');
    expect(options?.steps.map((step) => step.label)).toEqual([
      `Mint 1,000 ${S0}`,
      `Mint 1,000 ${S1}`,
    ]);
    expect(options?.successMessage).toBe(`Minted 1,000 ${S0} and 1,000 ${S1}.`);
  });

  test('no wallet: dashes, the connect prompt, and the button still enabled', async () => {
    setWallet();
    setBalances(undefined);
    const tx = setTx('faucet');
    await show();
    expect(faucetCard().getAllByText('—')).toHaveLength(2);
    expect(faucetCard().getByText('No wallet connected.')).toBeTruthy();
    expect(faucetCard().getByText('Connect a wallet to mint.')).toBeTruthy();
    const button = faucetCard().getByRole('button', { name: 'Mint 1,000 of each' });
    expect((button as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(button);
    expect(tx.run).toHaveBeenCalledTimes(1);
  });

  test('balances on their way', async () => {
    setBalances(undefined, { isLoading: true });
    await show();
    expect(faucetCard().getByText('Reading your balances…')).toBeTruthy();
    expect(faucetCard().queryByText('—')).toBeNull();
  });

  test('balances could not be read: the reason and a retry', async () => {
    const refetch = vi.fn(async () => undefined);
    setBalances(undefined, { isError: true, error: new Error('fetch failed'), refetch });
    await show();
    expect(faucetCard().getAllByText('—')).toHaveLength(2);
    fireEvent.click(faucetCard().getByRole('button', { name: 'Try again' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  test('a native token 0 is not minted: one token, one confirmation', async () => {
    const native: DeploymentManifest = {
      ...MANIFEST,
      demoPool: { ...MANIFEST.demoPool, currency0: zeroAddress, token0Symbol: 'ETH' },
    };
    const tx = setTx('faucet');
    await show(createTestNetwork({ manifest: native }));
    expect(faucetCard().getByText('Your ETH')).toBeTruthy();
    expect(faucetCard().getByText('One wallet confirmation.')).toBeTruthy();
    fireEvent.click(faucetCard().getByRole('button', { name: `Mint 1,000 ${S1}` }));
    const options = tx.run.mock.calls[0]?.[0];
    expect(options?.steps.map((step) => step.id)).toEqual(['mint1']);
    expect(options?.successMessage).toBe(`Minted 1,000 ${S1}.`);
  });

  test('minting: progress, then the success sentence', async () => {
    setTx('faucet', {
      ...IDLE_TX,
      phase: 'running',
      stage: 'confirming',
      key: 'faucet',
      steps: [
        {
          id: 'mint0',
          label: `Mint 1,000 ${S0}`,
          doneLabel: `1,000 ${S0} minted`,
          status: 'done',
          hash: HASH,
        },
        {
          id: 'mint1',
          label: `Mint 1,000 ${S1}`,
          doneLabel: `1,000 ${S1} minted`,
          status: 'confirming',
          hash: HASH,
        },
      ],
      activeIndex: 1,
    });
    await show();
    expect(faucetCard().getByText(`1,000 ${S0} minted`)).toBeTruthy();
    expect(faucetCard().getByRole('button', { name: /Waiting for the network/ })).toBeTruthy();
    cleanup();

    setTx('faucet', {
      ...IDLE_TX,
      phase: 'success',
      key: 'faucet',
      hash: HASH,
      hashes: [HASH],
      successMessage: `Minted 1,000 ${S0} and 1,000 ${S1}.`,
    });
    await show();
    expect(faucetCard().getByText(`Minted 1,000 ${S0} and 1,000 ${S1}.`)).toBeTruthy();
  });
});

describe('Testnet tools: loading, empty, error', () => {
  test('loading: the price is on its way, the form is already usable', async () => {
    mocks.telemetry = { data: undefined, isError: false, isFetching: true };
    await show();
    expect(swapCard().getByText('Reading the price…')).toBeTruthy();
    expect(screen.getByText('Reading prices from the chain…')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Price history' })).toBeNull();
    // With no known price the sign of the target decides the arrows; no tile is held back.
    expect(quickTargets().map((button) => button.getAttribute('aria-label')?.slice(0, 20))).toEqual(
      [
        'Push the price down ',
        'Push the price down ',
        'Push the price down ',
        'Push the price up to',
        'Push the price up to',
      ],
    );
    expect(quickTargets().every((tile) => !(tile as HTMLButtonElement).disabled)).toBe(true);
  });

  test('empty: the pool has no recorded price yet', async () => {
    setTelemetry(null);
    const tx = setTx('swap');
    await show();
    expect(swapCard().getByText('No price recorded yet')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'No prices recorded yet' })).toBeTruthy();
    // The first swap can still be sent: the sign of the target picks the token.
    fireEvent.click(quickTargets()[0] as HTMLElement);
    expect(tx.run.mock.calls[0]?.[0].steps[0]?.label).toBe(`Top up ${S0}`);
  });

  test('error: the node did not answer and nothing is cached', async () => {
    mocks.telemetry = { data: undefined, isError: true, isFetching: false };
    await show();
    expect(swapCard().getByText('Price unavailable')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'The line went quiet' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Use another node' })).toBeTruthy();
  });

  test('a failed refresh keeps the price on screen', async () => {
    setTelemetry(60, { isError: true });
    await show();
    expect(swapCard().getByText(`tick ${displayTick(60)} · ${displayTickPrice(60)}`)).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'The line went quiet' })).toBeNull();
  });
});

describe('Testnet tools: networks without the tools', () => {
  test('no contracts: the not-deployed state, and no controls', async () => {
    await show(createTestNetwork({ chainId: 130 }));
    expect(screen.getByText('Unichain Mainnet is not live yet.')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Move the price' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Get demo tokens' })).toBeNull();
  });

  test('contracts but not a test network: says so, and no controls', async () => {
    await show(createTestNetwork({ chainId: 130, isReady: true }));
    expect(screen.getByText('Unichain Mainnet is not a test network.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Network settings' }).getAttribute('href')).toBe(
      '/settings',
    );
    expect(screen.queryByRole('heading', { name: 'Move the price' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Mint/ })).toBeNull();
  });

  test('no demo router: swaps are replaced by a notice, the faucet stays', async () => {
    const noRouter: DeploymentManifest = { ...MANIFEST, swapRouter: zeroAddress };
    await show(createTestNetwork({ manifest: noRouter }));
    expect(swapCard().getByText('No demo router on this network.')).toBeTruthy();
    expect(swapCard().getByText('DemoPoolRouter')).toBeTruthy();
    expect(screen.queryByRole('group', { name: QUICK_LABEL })).toBeNull();
    expect(screen.queryByLabelText('Or type a target tick')).toBeNull();
    expect(faucetCard().getByRole('button', { name: 'Mint 1,000 of each' })).toBeTruthy();
  });
});
