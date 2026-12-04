import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { maxUint256, parseUnits } from 'viem';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  IDLE_TX,
  type RunTransactionOptions,
  type TransactionHandle,
  type TxResult,
  type TxState,
} from '../../data';
import { createTestNetwork, TestProviders } from '../../data/testing/testNetwork';
import { DEPLOYMENTS } from '../../generated/deployments';
import type { NetworkContextValue } from '../../hooks/useNetwork';
import { displayTickPrice } from '../../lib/display';
import { DEFAULT_GUARDRAILS } from '../../lib/guardrails';
import { DepositPage } from '../../pages/Deposit';
import { handOffToDeposit, resetLeashStore } from '../../state';
import type { Wallet } from '../../wallet';
import { resetDepositDraft } from './draft';

const mocks = vi.hoisted(() => ({
  wallet: null as unknown,
  telemetry: null as unknown,
  compare: null as unknown,
  balances: null as unknown,
  tx: null as unknown,
  /** Basis points by lower-case strategy address, as `useStrategyFee` would have read them. */
  strategyFees: {} as Record<string, number | undefined>,
  strategyFeeAsked: [] as (string | undefined)[],
}));

vi.mock('../../wallet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../wallet')>()),
  useWallet: () => mocks.wallet,
}));

vi.mock('../../data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data')>()),
  useTelemetry: () => mocks.telemetry,
  useCompare: () => mocks.compare,
  useTokenBalances: () => mocks.balances,
  useTransaction: () => mocks.tx,
  useStrategyFee: (strategy: string | undefined) => {
    mocks.strategyFeeAsked.push(strategy);
    const perfFeeBps = strategy ? mocks.strategyFees[strategy.toLowerCase()] : undefined;
    return { perfFeeBps, isLoading: perfFeeBps === undefined };
  },
}));

const MANIFEST = DEPLOYMENTS[1301];
const S0 = MANIFEST.demoPool.token0Symbol;
const S1 = MANIFEST.demoPool.token1Symbol;
const ADDRESS = '0x00000000000000000000000000000000000000A1';
const HASH = `0x${'1'.repeat(64)}` as const;
const wei = (text: string) => parseUnits(text, 18);
const ZERO = 0n;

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

function setTx(state: TxState = IDLE_TX) {
  const handle = {
    state,
    isRunning: state.phase === 'running',
    run: vi.fn<(options: RunTransactionOptions) => Promise<TxResult>>(async () => ({
      ok: false,
      error: { kind: 'other', title: 'stub', detail: null, code: null, raw: 'stub' },
    })),
    reset: vi.fn<() => void>(),
  } satisfies TransactionHandle;
  mocks.tx = handle;
  return handle;
}

function setTelemetry(latestTick: number | null, extra: Record<string, unknown> = {}) {
  mocks.telemetry = {
    data: {
      observations: [],
      latestTick,
      twapTick: latestTick,
      hasTwap: latestTick !== null,
      observationCount: latestTick === null ? 0 : 5,
      autoQueueLength: 0,
      nextId: 4n,
    },
    isError: false,
    isFetching: false,
    ...extra,
  };
}

/** Replay results in contract order: hold flat, trailing ahead, volatility behind it. */
function setCompareRows() {
  const row = (strategy: string, pctText: string, perfFeeBps: number) => ({
    strategy,
    perfFeeBps,
    delta: { pctText, bpsText: '', sign: 'flat' },
  });
  mocks.compare = {
    view: 'rows',
    rows: [
      row(MANIFEST.strategies.hold, '0.00%', 0),
      row(MANIFEST.strategies.trailing, '+0.30%', 1500),
      row(MANIFEST.strategies.volatility, '-0.12%', 1250),
    ],
  };
}

function setBalances(data: unknown, extra: Record<string, unknown> = {}) {
  mocks.balances = { data, isError: false, isLoading: false, ...extra };
}

/** The page inside the providers and a router that knows the paths its links point at. */
async function show(network: NetworkContextValue = createTestNetwork()) {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const routeTree = rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: '/deposit', component: DepositPage }),
    ...['/', '/compare', '/positions', '/testnet', '/settings'].map((path) =>
      createRoute({ getParentRoute: () => rootRoute, path, component: () => null }),
    ),
  ]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/deposit'] }),
  });
  render(
    <TestProviders network={network}>
      <RouterProvider router={router as never} />
    </TestProviders>,
  );
  await screen.findByRole('heading', { level: 1, name: 'Open a position' });
}

const mainButton = (name = 'Deposit with TrailingRange') => screen.getByRole('button', { name });
const review = () => within(screen.getByRole('complementary', { name: 'Review' }));

beforeEach(() => {
  resetLeashStore();
  resetDepositDraft();
  connected();
  setTx();
  setTelemetry(180);
  setCompareRows();
  setBalances({ bal0: wei('750'), bal1: wei('750'), allow0: ZERO, allow1: maxUint256 });
  // The strategy's own fee read has not answered: the fee on screen is the comparison's.
  mocks.strategyFees = {};
  mocks.strategyFeeAsked = [];
});

afterEach(() => {
  cleanup();
});

describe('Open a position: loaded', () => {
  test('five steps, the review and the main button, drawn from live values', async () => {
    await show();

    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual([
      'Pick a strategy',
      'Choose your starting range',
      'Say how much to deposit',
      'Set your guardrails',
      'Move automatically during swaps',
      'Review',
    ]);

    // 1: three strategies in contract order, TrailingRange selected, replay chips from the query.
    const cards = screen.getAllByRole('radio');
    expect(cards.map((card) => card.textContent)).toEqual([
      'HoldNever moves. The passive control group.0.00% in your replay',
      'TrailingRangeFollows the price when it leaves your range.+0.30% in your replay',
      'VolatilityWidthTighter in calm markets, wider in choppy ones.−0.12% in your replay',
    ]);
    expect(cards.map((card) => card.getAttribute('aria-checked'))).toEqual([
      'false',
      'true',
      'false',
    ]);

    // 2: ticks with their prices, the track with the price now.
    expect(screen.getByLabelText('Lower tick')).toHaveProperty('value', '-120');
    expect(screen.getByLabelText('Upper tick')).toHaveProperty('value', '120');
    expect(screen.getByText(`Price ${displayTickPrice(-120)} ${S1} per ${S0}`)).toBeTruthy();
    expect(screen.getByText(`Price ${displayTickPrice(120)} ${S1} per ${S0}`)).toBeTruthy();
    expect(
      screen.getByRole('img', {
        name: 'Your range covers ticks −120 to +120. The current price, tick +180, is above it.',
      }),
    ).toBeTruthy();
    expect(screen.getByText('Price now +180')).toBeTruthy();
    expect(screen.getByText(/^Width 240 ticks, in steps of 60\./)).toBeTruthy();
    expect(screen.queryByText('Copied from your comparison')).toBeNull();

    // 3: both amounts, balances, the quick amounts.
    expect(screen.getByLabelText(`${S0}, up to`)).toHaveProperty('value', '10');
    expect(screen.getByLabelText(`${S1}, up to`)).toHaveProperty('value', '10');
    expect(screen.getAllByText('Balance 750.00')).toHaveLength(2);
    expect(screen.getByRole('button', { name: '10' }).getAttribute('aria-pressed')).toBe('true');
    expect(
      screen
        .getByRole('link', { name: 'Need demo tokens? Mint 1,000 of each' })
        .getAttribute('href'),
    ).toBe('/testnet');

    // 4: the six rules, plain label first, contract term underneath, basis points as percent.
    expect(screen.getByLabelText('Narrowest range')).toHaveProperty('value', '120');
    expect(screen.getByLabelText('Widest range')).toHaveProperty('value', '600');
    expect(screen.getByLabelText('Biggest shift per move')).toHaveProperty('value', '600');
    expect(screen.getByLabelText('Moves per day')).toHaveProperty('value', '4');
    expect(screen.getByLabelText('Keep at least this much working')).toHaveProperty('value', '50');
    expect(screen.getByLabelText('Stay near the average price')).toHaveProperty('value', '400');
    for (const term of ['minWidth', 'maxWidth', 'maxDrift']) {
      expect(screen.getByText(term)).toBeTruthy();
    }
    expect(screen.getByText('maxMovesPerDay').parentElement?.textContent).toBe(
      'maxMovesPerDay · 0 pauses all moves',
    );
    expect(screen.getByText('minDeployedBps').parentElement?.textContent).toBe(
      'minDeployedBps · 5000',
    );
    expect(screen.getByText('maxTwapDeviation').parentElement?.textContent).toBe(
      'maxTwapDeviation · 0 turns it off',
    );
    expect(
      screen.getByRole('link', { name: 'Test them in Compare first' }).getAttribute('href'),
    ).toBe('/compare');

    // 5: automatic moves on by default.
    expect(
      screen
        .getByRole('switch', { name: 'Move automatically during swaps' })
        .getAttribute('aria-checked'),
    ).toBe('true');

    // Review.
    const rows = review()
      .getAllByRole('term')
      .map((term) => [term.textContent, term.nextElementSibling?.textContent]);
    expect(rows).toEqual([
      ['Strategy', 'TrailingRange'],
      ['Starting range', `−120 to +120${displayTickPrice(-120)} to ${displayTickPrice(120)}`],
      ['Deposit, up to', `10 ${S0} + 10 ${S1}`],
      [
        'Guardrails',
        '120 to 600 wide · shift up to 6004 moves a day · 50% working±400 from average',
      ],
      ['Automatic moves', 'On'],
      ['Strategy fee', '15% of gains above your benchmarkNothing if it does not beat it'],
    ]);
    expect(
      review()
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      `1Approve ${S0} for LeashHook`,
      `Done: ${S1} is already approved`,
      '2Confirm the deposit',
    ]);
    expect(mainButton()).toHaveProperty('disabled', false);
    expect(screen.queryByText('No wallet connected.')).toBeNull();
  });

  test('picking a strategy renames the button and the fee', async () => {
    await show();
    fireEvent.click(screen.getByRole('radio', { name: /^Hold/ }));
    expect(mainButton('Deposit with Hold')).toBeTruthy();
    expect(review().getByText('None')).toBeTruthy();
    expect(review().getByText('This strategy takes no fee')).toBeTruthy();
  });

  test('quick amounts set both fields', async () => {
    await show();
    fireEvent.click(screen.getByRole('button', { name: '50' }));
    expect(screen.getByLabelText(`${S0}, up to`)).toHaveProperty('value', '50');
    expect(screen.getByLabelText(`${S1}, up to`)).toHaveProperty('value', '50');
    expect(screen.getByRole('button', { name: '50' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '10' }).getAttribute('aria-pressed')).toBe('false');
    expect(review().getByText(`50 ${S0} + 50 ${S1}`)).toBeTruthy();
  });

  test('the percentage is stored as basis points', async () => {
    await show();
    fireEvent.change(screen.getByLabelText('Keep at least this much working'), {
      target: { value: '52.5' },
    });
    expect(screen.getByText('minDeployedBps').parentElement?.textContent).toBe(
      'minDeployedBps · 5250',
    );
    expect(review().getByText(/52\.50% working/)).toBeTruthy();
  });

  test('a preset sets the rules and the starting range', async () => {
    await show();
    const preset = screen.getByRole('button', { name: /^Strict guardrails/ });
    expect(preset.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(preset);
    expect(preset.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByLabelText('Narrowest range')).toHaveProperty('value', '240');
    expect(screen.getByLabelText('Moves per day')).toHaveProperty('value', '2');
    expect(screen.getByLabelText('Keep at least this much working')).toHaveProperty('value', '70');
    expect(screen.getByLabelText('Lower tick')).toHaveProperty('value', '-120');
  });

  test('the switch turns automatic moves off', async () => {
    await show();
    fireEvent.click(screen.getByRole('switch', { name: 'Move automatically during swaps' }));
    const term = review().getByText('Automatic moves');
    expect(term.nextElementSibling?.textContent).toBe('Off');
  });

  test('a balance below the amount is said, with the way to demo tokens', async () => {
    setBalances({ bal0: wei('4'), bal1: wei('1000'), allow0: ZERO, allow1: ZERO });
    await show();
    expect(screen.getByText(`Your wallet holds less ${S0} than this.`)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Get demo tokens' }).getAttribute('href')).toBe(
      '/testnet',
    );
    // A hint only: the button is not held back.
    expect(mainButton()).toHaveProperty('disabled', false);
  });
});

describe('Open a position: states of its reads', () => {
  test('loading: a block for the track, no chips, no balances', async () => {
    mocks.telemetry = { data: undefined, isError: false, isFetching: true };
    mocks.compare = { view: 'loading', rows: undefined };
    setBalances(undefined, { isLoading: true });
    await show();

    expect(screen.getAllByRole('status').map((status) => status.textContent)).toEqual([
      'Reading prices from the chain…',
      'Checking token allowances…',
    ]);
    expect(screen.queryByRole('img', { name: /^Your range covers/ })).toBeNull();
    expect(screen.queryByText(/in your replay/)).toBeNull();
    expect(screen.getAllByText('Balance —')).toHaveLength(2);
    expect(review().getByText('Only on gains above your benchmark')).toBeTruthy();
    expect(
      review()
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      `1Approve ${S0} for LeashHook, if needed`,
      `2Approve ${S1} for LeashHook, if needed`,
      '3Confirm the deposit',
    ]);
    // The form itself does not wait for any read.
    expect(screen.getByLabelText('Lower tick')).toHaveProperty('value', '-120');
    expect(mainButton()).toHaveProperty('disabled', false);
  });

  test.each([['empty'], ['loading'], ['error'], ['invalid']])(
    'the comparison has no rows (%s): the review names the fee the strategy itself reports',
    async (view) => {
      mocks.compare = { view, rows: undefined };
      mocks.strategyFees = {
        [MANIFEST.strategies.hold.toLowerCase()]: 0,
        [MANIFEST.strategies.trailing.toLowerCase()]: 1500,
        [MANIFEST.strategies.volatility.toLowerCase()]: 1250,
      };
      await show();

      const feeRow = () =>
        review()
          .getAllByRole('term')
          .map((term) => [term.textContent, term.nextElementSibling?.textContent])
          .find(([label]) => label === 'Strategy fee');
      expect(feeRow()).toEqual([
        'Strategy fee',
        '15% of gains above your benchmarkNothing if it does not beat it',
      ]);
      expect(review().queryByText('Only on gains above your benchmark')).toBeNull();
      // Asked for the selected strategy, by the address in the manifest.
      expect(mocks.strategyFeeAsked.at(-1)).toBe(MANIFEST.strategies.trailing);

      fireEvent.click(screen.getByRole('radio', { name: /^VolatilityWidth/ }));
      expect(feeRow()).toEqual([
        'Strategy fee',
        '12.50% of gains above your benchmarkNothing if it does not beat it',
      ]);
      expect(mocks.strategyFeeAsked.at(-1)).toBe(MANIFEST.strategies.volatility);

      fireEvent.click(screen.getByRole('radio', { name: /^Hold/ }));
      expect(feeRow()).toEqual(['Strategy fee', 'NoneThis strategy takes no fee']);
    },
  );

  test('neither the comparison nor the strategy has answered: the general words, no number', async () => {
    mocks.compare = { view: 'loading', rows: undefined };
    await show();
    expect(review().getByText('Only on gains above your benchmark')).toBeTruthy();
    expect(review().getByText('Set by the strategy')).toBeTruthy();
  });

  test('empty: a pool with no recorded price', async () => {
    setTelemetry(null);
    await show();
    expect(screen.getByRole('heading', { level: 3, name: 'No price recorded yet' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Your range covers ticks −120 to +120.' })).toBeTruthy();
    expect(screen.queryByText(/^Price now/)).toBeNull();
  });

  test('error: the node did not answer and nothing is cached', async () => {
    mocks.telemetry = { data: undefined, isError: true, isFetching: false };
    mocks.compare = { view: 'error', rows: undefined };
    await show();
    expect(screen.getByRole('heading', { name: 'The line went quiet' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Use another node' }).getAttribute('href')).toBe(
      '/settings',
    );
    // The range is still drawn, without a price, and the form is still there.
    expect(screen.getByRole('img', { name: 'Your range covers ticks −120 to +120.' })).toBeTruthy();
    expect(mainButton()).toBeTruthy();
  });

  test('a failed refresh keeps the price that was read', async () => {
    setTelemetry(240, { isError: true });
    await show();
    expect(screen.queryByText('The line went quiet')).toBeNull();
    expect(screen.getByText('Price now +240')).toBeTruthy();
  });

  test('not deployed: the shared state instead of the form', async () => {
    await show(createTestNetwork({ chainId: 130, isReady: false }));
    expect(screen.getByText('Unichain Mainnet is not live yet.')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Pick a strategy' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Deposit with/ })).toBeNull();
  });
});

describe('Open a position: wallet', () => {
  test('no wallet: the notice, and the button stays enabled (the runner answers)', async () => {
    setWallet();
    setBalances(undefined);
    const tx = setTx();
    await show();

    expect(review().getByText('No wallet connected.')).toBeTruthy();
    expect(review().getByRole('button', { name: 'Connect wallet' })).toBeTruthy();
    expect(screen.getAllByText('Balance —')).toHaveLength(2);
    expect(mainButton()).toHaveProperty('disabled', false);
    fireEvent.click(mainButton());
    expect(tx.run).toHaveBeenCalledTimes(1);
  });

  test('wallet on another network: the notice, and the button stays enabled', async () => {
    connected(1);
    const tx = setTx();
    await show();
    expect(review().getByText('Your wallet is on chain 1.')).toBeTruthy();
    expect(review().getByRole('button', { name: 'Switch to Unichain Sepolia' })).toBeTruthy();
    fireEvent.click(mainButton());
    expect(tx.run).toHaveBeenCalledTimes(1);
  });

  test('held back only while the wallet is loading or unavailable', async () => {
    setWallet({ status: 'loading' });
    await show();
    expect(mainButton()).toHaveProperty('disabled', true);
    cleanup();

    setWallet({
      status: 'unavailable',
      unavailableCode: 'no-browser-wallet',
      unavailableReason: 'none',
    });
    await show();
    expect(mainButton()).toHaveProperty('disabled', true);
    expect(review().getByText('No browser wallet found.')).toBeTruthy();
  });
});

describe('Open a position: sending', () => {
  test('the button hands the runner approve, approve, deposit built from the form', async () => {
    const tx = setTx();
    await show();
    fireEvent.click(screen.getByRole('radio', { name: /^VolatilityWidth/ }));
    fireEvent.change(screen.getByLabelText(`${S0}, up to`), { target: { value: '2.5' } });
    fireEvent.change(screen.getByLabelText('Lower tick'), { target: { value: '-180' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Move automatically during swaps' }));
    fireEvent.click(mainButton('Deposit with VolatilityWidth'));

    expect(tx.run).toHaveBeenCalledTimes(1);
    const options = tx.run.mock.calls[0]?.[0];
    if (!options) throw new Error('run was not called');
    expect(options.key).toBe('deposit');
    expect(options.invalidate).toBeUndefined();
    expect(options.successMessage).toBe(
      'Position opened with VolatilityWidth. Automatic moves are off.',
    );
    expect(options.steps.map((step) => step.id)).toEqual(['approve0', 'approve1', 'deposit']);
    const deposit = options.steps[2]?.call;
    if (!deposit || typeof deposit === 'function') throw new Error('expected a prebuilt call');
    expect(deposit.address).toBe(MANIFEST.leashHook);
    expect(deposit.functionName).toBe('deposit');
    expect(deposit.args).toEqual([
      {
        currency0: MANIFEST.demoPool.currency0,
        currency1: MANIFEST.demoPool.currency1,
        fee: MANIFEST.demoPool.fee,
        tickSpacing: MANIFEST.demoPool.tickSpacing,
        hooks: MANIFEST.demoPool.hooks,
      },
      MANIFEST.strategies.volatility,
      DEFAULT_GUARDRAILS,
      -180,
      120,
      wei('2.5'),
      wei('10'),
      false,
    ]);
    expect(deposit.value).toBe(ZERO);
  });

  test('messages wait for the first blur or the first press', async () => {
    const tx = setTx();
    await show();
    const lower = screen.getByLabelText('Lower tick');
    const upper = screen.getByLabelText('Upper tick');
    fireEvent.change(upper, { target: { value: '-120' } });
    expect(screen.queryByText('Lower tick must be strictly less than upper tick.')).toBeNull();
    expect(lower.getAttribute('aria-invalid')).toBeNull();

    fireEvent.blur(upper);
    expect(lower.getAttribute('aria-invalid')).toBe('true');
    expect(upper.getAttribute('aria-invalid')).toBe('true');
    // Printed once, under the first field; the second field points at the same words and keeps
    // its own price line.
    const message = screen.getByText('Lower tick must be strictly less than upper tick.');
    expect(lower.getAttribute('aria-describedby')).toBe(message.id);
    const upperNotes = (upper.getAttribute('aria-describedby') ?? '').split(' ');
    expect(upperNotes[0]).toBe(message.id);
    expect(upperNotes.map((id) => document.getElementById(id)?.textContent)).toEqual([
      'Lower tick must be strictly less than upper tick.',
      expect.stringMatching(/^Price /),
    ]);
    expect(tx.run).not.toHaveBeenCalled();
  });

  test('a broken range stops the deposit with the old sentence and focuses the field', async () => {
    const tx = setTx();
    await show();
    fireEvent.change(screen.getByLabelText('Upper tick'), { target: { value: '90' } });
    fireEvent.click(mainButton());

    expect(tx.run).not.toHaveBeenCalled();
    const alert = within(screen.getByRole('alert'));
    expect(alert.getByText('The deposit was not sent.')).toBeTruthy();
    expect(alert.getByText('Both ticks must be multiples of tickSpacing (60).')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Lower tick')));
  });

  test('a broken rule shows under its field and names the contract term', async () => {
    const tx = setTx();
    await show();
    fireEvent.change(screen.getByLabelText('Moves per day'), { target: { value: '70000' } });
    fireEvent.click(mainButton());

    expect(tx.run).not.toHaveBeenCalled();
    const field = screen.getByLabelText('Moves per day');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getAllByText('Must be between 0 and 65,535.')).toHaveLength(2);
    expect(within(screen.getByRole('alert')).getByText('maxMovesPerDay')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(field));
  });

  test('amounts: the old messages, both fields marked, focus on the first', async () => {
    const tx = setTx();
    await show();
    const amount0 = screen.getByLabelText(`${S0}, up to`);
    const amount1 = screen.getByLabelText(`${S1}, up to`);
    fireEvent.change(amount0, { target: { value: '1,000' } });
    fireEvent.click(mainButton());

    expect(tx.run).not.toHaveBeenCalled();
    expect(amount0.getAttribute('aria-invalid')).toBe('true');
    expect(amount1.getAttribute('aria-invalid')).toBe('true');
    // One message under the first field; the second field is described by the same element.
    const amountNote = document.getElementById(amount1.getAttribute('aria-describedby') ?? '');
    expect(amountNote?.textContent).toBe('Invalid token amount format.');
    expect(amount0.getAttribute('aria-describedby')).toBe(amountNote?.id);
    expect(
      within(screen.getByRole('alert')).getByText('Invalid token amount format.'),
    ).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(amount0));

    fireEvent.change(amount0, { target: { value: '' } });
    fireEvent.change(amount1, { target: { value: '0' } });
    // Typing clears the last failure; the field message follows the form.
    expect(screen.queryByRole('alert')).toBeNull();
    expect(
      screen.getAllByText('Enter a positive deposit amount for at least one token.').length,
    ).toBeGreaterThan(0);
    expect(review().getByText('—')).toBeTruthy();
  });

  test('while it runs: the live steps replace the list and the button says where it is', async () => {
    const step = (id: string, label: string, doneLabel: string, status: string) =>
      ({ id, label, doneLabel, status, hash: null }) as TxState['steps'][number];
    setTx({
      ...IDLE_TX,
      phase: 'running',
      stage: 'wallet',
      key: 'deposit',
      activeIndex: 2,
      steps: [
        step('approve0', `Approve ${S0} for LeashHook`, `${S0} approved`, 'done'),
        step('approve1', `Approve ${S1} for LeashHook`, `${S1} approved`, 'skipped'),
        step('deposit', 'Open the position', 'Position opened', 'wallet'),
      ],
    });
    await show();

    expect(screen.queryByText('Your wallet will ask you to')).toBeNull();
    const progress = within(screen.getByRole('list', { name: 'Transaction progress' }));
    expect(progress.getByText(`${S0} approved`)).toBeTruthy();
    expect(progress.queryByText(`Approve ${S1} for LeashHook`)).toBeNull();
    expect(progress.getByText('Confirm the deposit in your wallet')).toBeTruthy();
    expect(progress.getByText('Waiting for you')).toBeTruthy();
    const button = screen.getByRole('button', { name: /Waiting for wallet/ });
    expect(button.getAttribute('aria-busy')).toBe('true');
  });

  test('the refreshing stage: confirmed, figures being updated', async () => {
    const step = (id: string, label: string, doneLabel: string) =>
      ({ id, label, doneLabel, status: 'done', hash: HASH }) as TxState['steps'][number];
    setTx({
      ...IDLE_TX,
      phase: 'running',
      stage: 'refreshing',
      key: 'deposit',
      activeIndex: -1,
      hash: HASH,
      hashes: [HASH],
      steps: [step('deposit', 'Open the position', 'Position opened')],
    });
    await show();
    expect(screen.getByRole('button', { name: /Updating the figures/ })).toBeTruthy();
    const progress = within(screen.getByRole('list', { name: 'Transaction progress' }));
    expect(progress.getByText('Position opened')).toBeTruthy();
    expect(progress.getByText('Updating the figures')).toBeTruthy();
  });

  test('success: what was opened, and the way to it', async () => {
    const tx = setTx();
    await show();
    fireEvent.click(mainButton());
    cleanup();

    setTx({
      ...IDLE_TX,
      phase: 'success',
      key: 'deposit',
      hash: HASH,
      hashes: [HASH],
      successMessage: 'Position opened with TrailingRange. Automatic moves are on.',
    });
    await show();
    expect(tx.run).toHaveBeenCalledTimes(1);
    const status = within(
      screen
        .getByText('Position opened with TrailingRange.')
        .closest('[role="status"]') as HTMLElement,
    );
    expect(status.getByText('Automatic moves are on.')).toBeTruthy();
    expect(status.getByRole('link', { name: 'View position' }).getAttribute('href')).toBe(
      '/positions',
    );
    expect(status.getByRole('link', { name: /View transaction/ }).getAttribute('href')).toContain(
      HASH,
    );
    // The form is not reset after a deposit.
    expect(screen.getByLabelText(`${S0}, up to`)).toHaveProperty('value', '10');
    expect(mainButton()).toHaveProperty('disabled', false);
  });

  test('failure: plain words from the runner, with a way to try again', async () => {
    const tx = setTx({
      ...IDLE_TX,
      phase: 'error',
      key: 'deposit',
      error: {
        kind: 'rejected',
        title: 'You cancelled in your wallet.',
        detail: 'Nothing was sent.',
        code: null,
        raw: 'User rejected the request.',
      },
    });
    await show();
    expect(screen.getByText('You cancelled in your wallet.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(tx.run).toHaveBeenCalledTimes(1);
    // Editing an amount clears it, as the old form did.
    fireEvent.change(screen.getByLabelText(`${S1}, up to`), { target: { value: '11' } });
    expect(tx.reset).toHaveBeenCalled();
  });
});

describe('Open a position: settings handed over from Compare', () => {
  test('rules and range arrive, the screen says so, and an edit ends it', async () => {
    handOffToDeposit({
      rails: { ...DEFAULT_GUARDRAILS, maxWidth: 480, minDeployedBps: 5250 },
      tickLower: -240,
      tickUpper: 180,
    });
    await show();

    expect(screen.getByText('Copied from your comparison')).toBeTruthy();
    expect(screen.getByLabelText('Lower tick')).toHaveProperty('value', '-240');
    expect(screen.getByLabelText('Upper tick')).toHaveProperty('value', '180');
    expect(screen.getByLabelText('Widest range')).toHaveProperty('value', '480');
    expect(screen.getByLabelText('Keep at least this much working')).toHaveProperty(
      'value',
      '52.5',
    );
    // Strategy, amounts and the switch are left alone.
    expect(mainButton()).toBeTruthy();
    expect(screen.getByLabelText(`${S0}, up to`)).toHaveProperty('value', '10');

    fireEvent.change(screen.getByLabelText(`${S0}, up to`), { target: { value: '3' } });
    expect(screen.getByText('Copied from your comparison')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Upper tick'), { target: { value: '240' } });
    expect(screen.queryByText('Copied from your comparison')).toBeNull();
  });

  test('the form is kept when you leave the screen and come back', async () => {
    await show();
    fireEvent.click(screen.getByRole('radio', { name: /^Hold/ }));
    fireEvent.change(screen.getByLabelText(`${S1}, up to`), { target: { value: '7' } });
    cleanup();

    handOffToDeposit({ rails: DEFAULT_GUARDRAILS, tickLower: -60, tickUpper: 60 });
    await show();
    expect(mainButton('Deposit with Hold')).toBeTruthy();
    expect(screen.getByLabelText(`${S1}, up to`)).toHaveProperty('value', '7');
    expect(screen.getByLabelText('Lower tick')).toHaveProperty('value', '-60');
  });
});
