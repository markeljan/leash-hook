import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { type CompareRow, scoreCompareRows } from '../../data';
import { createTestNetwork, TestProviders } from '../../data/testing/testNetwork';
import { DEPLOYMENTS } from '../../generated/deployments';
import type { NetworkContextValue } from '../../hooks/useNetwork';
import { displayTickPrice } from '../../lib/display';
import { explorerAddressUrl } from '../../lib/format';
import {
  clampCenteredRange,
  DEFAULT_GUARDRAILS,
  GUARDRAIL_PRESETS,
  validateGuardrailsAndRange,
} from '../../lib/guardrails';
import { ComparePage } from '../../pages/Compare';
import {
  DEFAULT_SANDBOX,
  getLeashState,
  resetLeashStore,
  type SandboxState,
  setSandbox,
  updateSandbox,
} from '../../state';
import { toast } from '../../ui';

const mocks = vi.hoisted(() => ({
  telemetry: null as unknown,
  compare: null as unknown as Record<string, unknown>,
}));

vi.mock('../../data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data')>()),
  useTelemetry: () => mocks.telemetry,
  // The rules are checked live against the store, as the real hook does; a test may pin them.
  useCompare: () => {
    const { sandbox } = getLeashState();
    return {
      validation: validateGuardrailsAndRange(
        sandbox.rails,
        60,
        sandbox.tickLower,
        sandbox.tickUpper,
      ),
      ...mocks.compare,
    };
  },
}));

const MANIFEST = DEPLOYMENTS[1301];
const S1 = MANIFEST.demoPool.token1Symbol;
const { hold, trailing, volatility } = MANIFEST.strategies;
const AUTHOR = '0x00000000000000000000000000000000000000A1';
const E16 = 10n ** 16n;

function setTelemetry(latestTick: number | null) {
  mocks.telemetry = {
    data: latestTick === null ? undefined : { latestTick, observationCount: 8 },
    isError: false,
    isFetching: false,
  };
}

function setCompare(overrides: Record<string, unknown> = {}) {
  const handle = {
    view: 'loading',
    rows: undefined,
    candidates: [hold, trailing, volatility],
    minWindow: 2,
    maxSafeWindow: 171,
    displayWindow: 64,
    isPlaceholderData: false,
    error: null,
    refetch: vi.fn(async () => undefined),
    ...overrides,
  };
  mocks.compare = handle;
  return handle;
}

function row(
  strategy: `0x${string}`,
  valueE16: bigint,
  extra: Partial<CompareRow> = {},
): CompareRow {
  return {
    strategy,
    author: AUTHOR,
    perfFeeBps: 1000,
    liveWins: 0,
    liveTies: 0,
    liveLosses: 0,
    ...extra,
    replay: {
      strategyValue: valueE16 * E16,
      benchmarkValue: 2000n * E16,
      steps: 7,
      moves: 0,
      rejected: 0,
      finalLower: -120,
      finalUpper: 120,
      ...extra.replay,
    },
  };
}

/** Contract order: Hold flat, TrailingRange ahead (the leader), VolatilityWidth behind. */
function replayRows() {
  return scoreCompareRows([
    row(hold, 2000n, { perfFeeBps: 0, liveTies: 3 }),
    row(trailing, 2010n, {
      liveWins: 2,
      liveLosses: 1,
      replay: { moves: 2, rejected: 1, finalLower: 180, finalUpper: 420 } as CompareRow['replay'],
    }),
    row(volatility, 1996n, {
      replay: { moves: 4, finalLower: -240, finalUpper: 240 } as CompareRow['replay'],
    }),
  ]);
}

/** The page inside the providers and a router that knows the paths its links point at. */
async function show(network: NetworkContextValue = createTestNetwork()) {
  const rootRoute = createRootRoute({ component: () => <Outlet /> });
  const routeTree = rootRoute.addChildren([
    createRoute({ getParentRoute: () => rootRoute, path: '/compare', component: ComparePage }),
    ...['/', '/deposit', '/positions', '/testnet', '/settings'].map((path) =>
      createRoute({ getParentRoute: () => rootRoute, path, component: () => <p>at {path}</p> }),
    ),
  ]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/compare'] }),
  });
  render(
    <TestProviders network={network}>
      <RouterProvider router={router as never} />
    </TestProviders>,
  );
  await screen.findByRole('heading', { level: 1, name: 'Compare strategies' });
  return router;
}

const rules = () => within(screen.getByRole('region', { name: 'Your rules' }));
const slider = (name: string) => rules().getByRole('slider', { name }) as HTMLInputElement;
const sandbox = () => getLeashState().sandbox;

/** A sandbox holding exactly a preset's rules and range. */
function sandboxOf(index: number, window: number): SandboxState {
  const preset = GUARDRAIL_PRESETS[index];
  if (!preset) throw new Error(`no preset ${index}`);
  return { rails: preset.rails, tickLower: preset.tickLower, tickUpper: preset.tickUpper, window };
}

beforeEach(() => {
  resetLeashStore();
  setTelemetry(310);
  setCompare();
});

afterEach(() => {
  cleanup();
  toast.clear();
  vi.restoreAllMocks();
});

describe('page frame', () => {
  test('title, intro and the read-only chip; nothing about a wallet', async () => {
    await show();
    expect(
      screen.getByText(
        "Replay this pool's real price history under your rules and see how each strategy would have done against leaving your range alone.",
      ),
    ).toBeTruthy();
    expect(screen.getByText('Free and read-only. No wallet needed.')).toBeTruthy();
    expect(screen.queryByText(/No wallet connected/)).toBeNull();
    expect(screen.queryByRole('button', { name: /Connect wallet/ })).toBeNull();
  });
});

describe('results: states', () => {
  test('loading: one skeleton card per strategy and the status line', async () => {
    await show();
    expect(screen.getByRole('status').textContent).toBe('Reading prices from the chain…');
    expect(screen.queryByText('Result of your replay')).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
    // Valid rules can go to Open a position without waiting for a result, as in the old app.
    expect(screen.getByRole('link', { name: 'Use these settings' }).getAttribute('href')).toBe(
      '/deposit',
    );
  });

  test('not deployed: the shared state with the way to a network that is live', async () => {
    setCompare({ view: 'not-ready', candidates: [], maxSafeWindow: 512 });
    await show(createTestNetwork({ chainId: 130, isReady: false }));
    expect(screen.getByText('Unichain Mainnet is not live yet.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Network settings' })).toBeTruthy();
    expect(screen.queryByText('Result of your replay')).toBeNull();
    // The rules stay usable: they are local until a network can replay them.
    expect(rules().getByRole('button', { name: /Demo balanced/ })).toBeTruthy();
    expect(rules().getByText('Up to 512 prices.')).toBeTruthy();
  });

  test('unreachable: the node did not answer and nothing is cached', async () => {
    setCompare({
      view: 'error',
      error: {
        kind: 'network',
        title: 'Cannot reach the network.',
        detail: null,
        code: null,
        raw: '',
      },
    });
    await show();
    expect(screen.getByRole('heading', { name: 'The line went quiet' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Use another node' })).toBeTruthy();
  });

  test('not enough observations: says what the pool needs and where to make a swap', async () => {
    const compare = setCompare({
      view: 'error',
      error: new Error('execution reverted: NotEnoughHistory()'),
    });
    await show();
    expect(screen.getByRole('heading', { name: 'Not enough price history yet' })).toBeTruthy();
    expect(
      screen.getByText(
        'The pool needs two closed blocks with a trade. Swap once more, then try again.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('NotEnoughHistory')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Testnet tools' }).getAttribute('href')).toBe(
      '/testnet',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(compare.refetch).toHaveBeenCalledTimes(1);
    // A fresh pool has no replay yet; the rules can still be handed to Open a position.
    expect(screen.getByRole('link', { name: 'Use these settings' }).getAttribute('href')).toBe(
      '/deposit',
    );
  });

  test('any other failure: plain words, the contract term, and a retry', async () => {
    const compare = setCompare({
      view: 'error',
      error: new Error('execution reverted: ComparisonTooLarge()'),
    });
    await show();
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('That replay is too long.');
    expect(alert.textContent).toContain('Shorten the history window, then try again.');
    expect(alert.textContent).toContain('ComparisonTooLarge');
    expect(screen.getByText('Backtester.compare')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(compare.refetch).toHaveBeenCalledTimes(1);
  });

  test('empty: the network has contracts but nothing to replay', async () => {
    setCompare({ view: 'empty', candidates: [] });
    await show();
    expect(
      screen.getByRole('heading', { name: 'Nothing to compare on this network' }),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Network settings' }).getAttribute('href')).toBe(
      '/settings',
    );
  });

  test('invalid rules: the exact messages, in the results and next to the fields', async () => {
    setSandbox({
      ...DEFAULT_SANDBOX,
      rails: { ...DEFAULT_GUARDRAILS, minWidth: 30 },
      tickLower: 120,
      tickUpper: 120,
    });
    setCompare({ view: 'invalid' });
    await show();

    // Next to the fields: one alert for the range, both tick inputs marked, the rule under its slider.
    const alert = rules().getByRole('alert');
    expect(
      within(alert).getByText('Lower tick must be strictly less than upper tick.'),
    ).toBeTruthy();
    const lower = rules().getByLabelText('Lower tick');
    const upper = rules().getByLabelText('Upper tick');
    for (const input of [lower, upper]) {
      expect(input.getAttribute('aria-invalid')).toBe('true');
      const ids = (input.getAttribute('aria-describedby') ?? '').split(' ');
      expect(ids).toContain(alert.parentElement?.id);
      // `invalid` marks the field and leaves its price line in place.
      const notes = ids.map((id) => document.getElementById(id)?.textContent ?? '');
      expect(notes.some((text) => text.startsWith('Price '))).toBe(true);
    }
    const minWidth = slider('Narrowest range');
    expect(minWidth.getAttribute('aria-invalid')).toBe('true');
    const noteId = minWidth.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(noteId)?.textContent).toBe(
      'minWidth · Must be an integer in [60, 1,774,440].',
    );

    // In place of the results.
    const notice = screen.getByText(/Adjust the starting range or guardrails/).closest('div');
    expect(notice?.textContent).toContain(
      'Adjust the starting range or guardrails in Your rules to satisfy GuardrailsLib constraints.',
    );
    const lines = within(notice?.parentElement as HTMLElement)
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(lines).toEqual([
      'Lower tick must be strictly less than upper tick.',
      'minWidth · Must be an integer in [60, 1,774,440].',
    ]);
    expect(screen.queryByRole('link', { name: /Use these settings/ })).toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  test('a range outside the width limits is reported with the old sentence', async () => {
    setSandbox({ ...DEFAULT_SANDBOX, rails: { ...DEFAULT_GUARDRAILS, minWidth: 300 } });
    setCompare({ view: 'invalid' });
    await show();
    expect(
      within(rules().getByRole('alert')).getByText(
        'Range width (240) must stay within [300, 600].',
      ),
    ).toBeTruthy();
  });
});

describe('results: loaded', () => {
  beforeEach(() => {
    setCompare({ view: 'rows', rows: replayRows() });
  });

  test('the banner names the leader, its gain and the steps replayed', async () => {
    await show();
    const banner = within(
      screen.getByRole('region', { name: 'TrailingRange beat doing nothing by 0.50%' }),
    );
    expect(banner.getByText('Result of your replay')).toBeTruthy();
    expect(
      banner.getByText('Across 7 price steps of real pool history, before its fee.'),
    ).toBeTruthy();
    expect(banner.getByRole('link', { name: 'Use these settings' }).getAttribute('href')).toBe(
      '/deposit',
    );
  });

  test('three cards in contract order, the leader marked', async () => {
    await show();
    const cards = screen.getAllByRole('article');
    expect(
      cards.map((card) => within(card).getByRole('heading', { level: 3 }).textContent),
    ).toEqual(['Hold', 'TrailingRange', 'VolatilityWidth']);
    const [holdCard, trailingCard, volatilityCard] = cards.map((card) => within(card));

    expect(trailingCard?.getByText('Leader')).toBeTruthy();
    expect(trailingCard?.getByText('20.1000')).toBeTruthy();
    expect(trailingCard?.getByText(S1)).toBeTruthy();
    expect(trailingCard?.getByText('+0.50% vs doing nothing')).toBeTruthy();
    expect(trailingCard?.getByText('2, plus 1 blocked by your rules')).toBeTruthy();
    expect(trailingCard?.getByText('10%')).toBeTruthy();
    expect(trailingCard?.getByText('+180 to +420')).toBeTruthy();
    expect(trailingCard?.getByText('2 wins · 0 ties · 1 loss')).toBeTruthy();
    const link = trailingCard?.getByRole('link');
    expect(link?.getAttribute('href')).toBe(explorerAddressUrl(MANIFEST.explorerUrl, trailing));
    expect(link?.getAttribute('target')).toBe('_blank');
    expect(link?.textContent).toContain(`${trailing.slice(0, 6)}…${trailing.slice(-4)}`);

    expect(volatilityCard?.getByText('Adapts to volatility')).toBeTruthy();
    expect(volatilityCard?.getByText('19.9600')).toBeTruthy();
    expect(volatilityCard?.getByText('−0.20% vs doing nothing')).toBeTruthy();
    expect(volatilityCard?.getByText('4, none blocked')).toBeTruthy();
    expect(volatilityCard?.getByText('−240 to +240')).toBeTruthy();
    expect(volatilityCard?.getByText('Nothing settled yet')).toBeTruthy();

    expect(holdCard?.getByText('The control group')).toBeTruthy();
    expect(holdCard?.getByText('20.0000')).toBeTruthy();
    expect(holdCard?.getByText('0.00%, same as doing nothing')).toBeTruthy();
    expect(holdCard?.getByText('None, by design')).toBeTruthy();
    expect(holdCard?.getByText('0%')).toBeTruthy();
    expect(holdCard?.getByText('0 wins · 3 ties · 0 losses')).toBeTruthy();
    expect(holdCard?.queryByText('Leader')).toBeNull();

    // The meter: relative to the largest gap, 6% when flat (the old bar rule).
    const widths = cards.map((card) =>
      Number.parseFloat((card.querySelector('[style*="width"]') as HTMLElement).style.width),
    );
    expect(widths).toEqual([6, 100, 40]);
  });

  test('the table repeats the rows with the contract units', async () => {
    await show();
    const table = screen.getByRole('table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent);
    expect(headers).toEqual([
      'Strategy',
      `Value (${S1})`,
      `Did nothing (${S1})`,
      'Difference',
      'Moves / blocked',
      'Final range',
      'Fee',
      'Live W / T / L',
    ]);
    const body = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((line) => [...line.children].map((cell) => cell.textContent));
    expect(body).toEqual([
      ['Hold', '20.0000', '20.0000', '0.00% (0.0 bps)', '0 / 0', '[−120, +120]', '0%', '0 / 3 / 0'],
      [
        'TrailingRange',
        '20.1000',
        '20.0000',
        '+0.50% (+50.0 bps)',
        '2 / 1',
        '[+180, +420]',
        '10%',
        '2 / 0 / 1',
      ],
      [
        'VolatilityWidth',
        '19.9600',
        '20.0000',
        '−0.20% (−20.0 bps)',
        '4 / 0',
        '[−240, +240]',
        '10%',
        '0 / 0 / 0',
      ],
    ]);
    expect(screen.getByRole('heading', { level: 2, name: 'Side by side' })).toBeTruthy();
  });

  test('the note explains the figures with the pool token', async () => {
    await show();
    expect(
      screen.getByText(
        `“Did nothing” is your starting range left untouched. Values are in ${S1} at the latest recorded price, before the strategy's fee. The replay runs on-chain with the same no-swap, average-price and move-limit rules the live hook enforces, so what you see here is what a real position would have been allowed to do. Past results do not predict future ones.`,
      ),
    ).toBeTruthy();
  });

  test('no leader: nobody is named and every card keeps its own tag', async () => {
    setCompare({
      view: 'rows',
      rows: scoreCompareRows([row(hold, 2000n), row(trailing, 2000n), row(volatility, 1990n)]),
    });
    await show();
    expect(
      screen.getByRole('heading', { level: 2, name: 'No strategy beat doing nothing' }),
    ).toBeTruthy();
    expect(
      screen.getByText('Across 7 price steps of real pool history, before fees.'),
    ).toBeTruthy();
    expect(screen.queryByText('Leader')).toBeNull();
    expect(screen.getByText('Follows the price')).toBeTruthy();
    expect(screen.getByText('The control group')).toBeTruthy();
    expect(screen.getByText('Adapts to volatility')).toBeTruthy();
    expect(screen.getByText('−0.50% vs doing nothing')).toBeTruthy();
  });

  test('while the next replay loads the previous rows stay on screen, marked as updating', async () => {
    setCompare({ view: 'rows', rows: replayRows(), isPlaceholderData: true });
    await show();
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Updating the replay for your new rules…');
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  test('no contract link where the network has no explorer', async () => {
    const network = createTestNetwork({ manifest: { ...MANIFEST, explorerUrl: '' } });
    await show(network);
    expect(within(screen.getAllByRole('article')[0] as HTMLElement).queryByRole('link')).toBeNull();
  });

  test('"Use these settings" hands the rules and the range to Open a position and goes there', async () => {
    const info = vi.spyOn(toast, 'info');
    setSandbox(sandboxOf(1, 100));
    const router = await show();
    expect(getLeashState().depositPreset).toBeNull();

    fireEvent.click(screen.getByRole('link', { name: 'Use these settings' }));

    const preset = getLeashState().depositPreset;
    expect(preset).toMatchObject({
      rails: GUARDRAIL_PRESETS[1]?.rails,
      tickLower: GUARDRAIL_PRESETS[1]?.tickLower,
      tickUpper: GUARDRAIL_PRESETS[1]?.tickUpper,
    });
    expect(preset).not.toHaveProperty('window');
    expect(info).toHaveBeenCalledWith(
      'Your rules and starting range were copied to Open a position.',
      expect.objectContaining({ duration: 2200 }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/deposit'));
    expect(await screen.findByText('at /deposit')).toBeTruthy();
  });
});

describe('your rules', () => {
  test('presets: the matching one is pressed; pressing another applies it and keeps the history', async () => {
    updateSandbox({ window: 100 });
    await show();
    const pressed = () =>
      GUARDRAIL_PRESETS.map((_, index) =>
        rules()
          .getAllByRole('button', { pressed: true })
          .includes(rules().getAllByRole('button')[index] as HTMLElement),
      );
    expect(pressed()).toEqual([true, false, false, false]);
    expect(rules().getByRole('button', { name: /Demo balanced/ }).textContent).toContain(
      'Matches the demo pool: ±120 start, 4 moves a day.',
    );

    fireEvent.click(rules().getByRole('button', { name: /Volatility adaptive/ }));
    const preset = GUARDRAIL_PRESETS[2];
    expect(sandbox()).toEqual({
      rails: preset?.rails,
      tickLower: preset?.tickLower,
      tickUpper: preset?.tickUpper,
      window: 100,
    });
    expect(pressed()).toEqual([false, false, true, false]);
  });

  test('an edited sandbox matches no preset', async () => {
    updateSandbox({ tickUpper: 180 });
    await show();
    expect(rules().queryAllByRole('button', { pressed: true })).toHaveLength(0);
  });

  test('starting range: width, prices, and typing goes straight to the shared sandbox', async () => {
    await show();
    expect(rules().getByText('Width 240 ticks')).toBeTruthy();
    const lower = rules().getByLabelText('Lower tick') as HTMLInputElement;
    const upper = rules().getByLabelText('Upper tick') as HTMLInputElement;
    expect([lower.value, upper.value]).toEqual(['-120', '120']);
    expect([lower.type, lower.step, lower.min, lower.max]).toEqual([
      'number',
      '60',
      '-887220',
      '887220',
    ]);
    expect(rules().getByText(`Price ${displayTickPrice(-120)}`)).toBeTruthy();
    expect(rules().getByText(`Price ${displayTickPrice(120)}`)).toBeTruthy();
    expect(rules().getByText('Ticks move in steps of 60 in this pool.')).toBeTruthy();

    fireEvent.change(lower, { target: { value: '-180' } });
    fireEvent.change(upper, { target: { value: '240' } });
    expect(sandbox()).toMatchObject({ tickLower: -180, tickUpper: 240 });
    expect(rules().getByText('Width 420 ticks')).toBeTruthy();

    // A cleared field is 0, as before; the validation then says what that means.
    fireEvent.change(upper, { target: { value: '' } });
    expect(sandbox().tickUpper).toBe(0);
    expect(upper.value).toBe('');
    fireEvent.blur(upper);
    expect(upper.value).toBe('0');
  });

  test('centre on the current price keeps the width and names the tick', async () => {
    updateSandbox({ tickLower: -60, tickUpper: 120 });
    await show();
    fireEvent.click(
      rules().getByRole('button', { name: 'Center on the current price (tick +310)' }),
    );
    const expected = clampCenteredRange(310, 180, 60, 120, 600);
    expect(expected).toEqual({ tickLower: 240, tickUpper: 420 });
    expect(sandbox()).toMatchObject(expected);
  });

  test('no centre button until a price is known', async () => {
    setTelemetry(null);
    await show();
    expect(rules().queryByRole('button', { name: /Center on the current price/ })).toBeNull();
  });

  test('the six guardrails: bounds, readouts and the contract term', async () => {
    await show();
    const facts = (name: string) => {
      const input = slider(name);
      const note = document.getElementById(input.getAttribute('aria-describedby') ?? '');
      return [
        input.min,
        input.max,
        input.step,
        input.value,
        input.getAttribute('aria-valuetext'),
        note?.textContent,
      ];
    };
    expect(facts('Narrowest range')).toEqual([
      '60',
      '1200',
      '60',
      '120',
      '120 ticks',
      'minWidth · how tight the strategy may squeeze',
    ]);
    expect(facts('Widest range')).toEqual([
      '60',
      '2400',
      '60',
      '600',
      '600 ticks',
      'maxWidth · how far it may spread out',
    ]);
    expect(facts('Biggest shift per move')).toEqual([
      '0',
      '1800',
      '60',
      '600',
      '600 ticks',
      'maxDrift · how far the center may travel at once',
    ]);
    expect(facts('Moves per day')).toEqual([
      '0',
      '24',
      '1',
      '4',
      '4 per UTC day',
      'maxMovesPerDay · set to 0 to pause all moves',
    ]);
    expect(facts('Keep at least this much working')).toEqual([
      '0',
      '9500',
      '250',
      '5000',
      '50%',
      'minDeployedBps 5000 · share that must stay in the pool after a move',
    ]);
    expect(facts('Stay near the average price')).toEqual([
      '0',
      '1200',
      '20',
      '400',
      '±400 ticks',
      'maxTwapDeviation · blocks moves during sudden spikes, 0 turns it off',
    ]);
  });

  test('the two width limits push each other; the other rules move alone', async () => {
    await show();
    fireEvent.change(slider('Narrowest range'), { target: { value: '720' } });
    expect(sandbox().rails).toMatchObject({ minWidth: 720, maxWidth: 720 });
    fireEvent.change(slider('Widest range'), { target: { value: '180' } });
    expect(sandbox().rails).toMatchObject({ minWidth: 180, maxWidth: 180 });

    fireEvent.change(slider('Biggest shift per move'), { target: { value: '240' } });
    fireEvent.change(slider('Moves per day'), { target: { value: '0' } });
    fireEvent.change(slider('Keep at least this much working'), { target: { value: '7250' } });
    fireEvent.change(slider('Stay near the average price'), { target: { value: '0' } });
    expect(sandbox().rails).toEqual({
      minWidth: 180,
      maxWidth: 180,
      maxDrift: 240,
      maxMovesPerDay: 0,
      minDeployedBps: 7250,
      maxTwapDeviation: 0,
    });
    expect(slider('Stay near the average price').getAttribute('aria-valuetext')).toBe('Off');
    expect(slider('Keep at least this much working').getAttribute('aria-valuetext')).toBe('72.50%');
  });

  test('history to replay: bounded by the safe maximum, shown capped, stored as chosen', async () => {
    updateSandbox({ window: 400 });
    setCompare({ displayWindow: 171 });
    await show();
    const history = slider('History to replay');
    expect([history.min, history.max, history.step, history.value]).toEqual([
      '2',
      '171',
      '1',
      '171',
    ]);
    expect(history.getAttribute('aria-valuetext')).toBe('171 prices');
    expect(rules().getByText('Up to 171 when comparing three strategies.')).toBeTruthy();
    expect(sandbox().window).toBe(400);

    fireEvent.change(history, { target: { value: '90' } });
    expect(sandbox().window).toBe(90);
  });

  test('reset to defaults restores the rules, the range and the history', async () => {
    setSandbox(sandboxOf(3, 12));
    await show();
    fireEvent.click(rules().getByRole('button', { name: 'Reset to defaults' }));
    expect(sandbox()).toEqual(DEFAULT_SANDBOX);
    expect(sandbox()).toEqual({
      rails: DEFAULT_GUARDRAILS,
      tickLower: -120,
      tickUpper: 120,
      window: 64,
    });
  });
});
