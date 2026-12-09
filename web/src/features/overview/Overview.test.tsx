import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { PoolTelemetryData, PositionsData } from '../../data';
import { createTestNetwork, TestProviders } from '../../data/testing/testNetwork';
import { DEPLOYMENTS } from '../../generated/deployments';
import type { NetworkContextValue } from '../../hooks/useNetwork';
import { displayTickPrice } from '../../lib/display';
import { formatTimestamp, shortAddress } from '../../lib/format';
import { formatUsd } from '../../lib/usd';
import { OverviewPage } from '../../pages/Overview';
import { resetLeashStore, updateSandbox } from '../../state';
import type { Wallet } from '../../wallet';
import { makePosition, OWNER, STRANGER } from '../positions/testing';

const ONE = 10n ** 18n;
const sepolia = DEPLOYMENTS[1301];
const T0 = 1_700_000_000;

const mocks = vi.hoisted(() => ({
  wallet: null as unknown,
  positions: null as unknown,
  telemetry: null as unknown,
  status: null as unknown,
  refreshAll: null as unknown,
}));

vi.mock('../../wallet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../wallet')>()),
  useWallet: () => mocks.wallet,
}));

vi.mock('../../data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data')>()),
  usePositions: () => mocks.positions,
  useTelemetry: () => mocks.telemetry,
  useNetworkStatus: () => mocks.status,
  refreshAll: () => (mocks.refreshAll as () => Promise<void>)(),
}));

// useTokenPrices reads the pool tick through this module directly, so it sees the same mocked
// telemetry as the page: LETH is priced from that tick, LUSD at $1.
vi.mock('../../data/useTelemetry', () => ({
  useTelemetry: () => mocks.telemetry,
}));

/** USD per LETH at a pool tick (LUSD is token 0 at $1): 1 / 1.0001^tick. */
function lethUsdAt(tick: number): number {
  return 1 / 1.0001 ** tick;
}

function setWallet(overrides: Partial<Wallet> = {}) {
  mocks.wallet = {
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
    connect: vi.fn(),
    disconnect: vi.fn(),
    switchChain: vi.fn(),
    writeContract: vi.fn(),
    retry: vi.fn(),
    clearError: vi.fn(),
    ...overrides,
  };
}

/** Five closing prices, one second apart; the last three closed above the default range. */
function telemetryData(overrides: Partial<PoolTelemetryData> = {}): PoolTelemetryData {
  const ticks = [30, 90, 150, 330, 210];
  return {
    observations: ticks.map((tick, index) => ({
      timestamp: T0 + index,
      tick,
      feeGrowth0X64: 0n,
      feeGrowth1X64: 0n,
    })),
    latestTick: 210,
    twapTick: 180,
    hasTwap: true,
    observationCount: 5,
    autoQueueLength: 2,
    nextId: 4n,
    ...overrides,
  };
}

function setTelemetry(
  data: PoolTelemetryData | undefined,
  extra: { isError?: boolean; isFetching?: boolean; error?: unknown } = {},
) {
  mocks.telemetry = {
    data,
    isError: extra.isError ?? false,
    isFetching: extra.isFetching ?? false,
    error: extra.error ?? null,
  };
}

function setPositions(
  data: PositionsData | undefined,
  extra: { isError?: boolean; error?: unknown } = {},
) {
  mocks.positions = {
    data,
    isError: extra.isError ?? false,
    error: extra.error ?? null,
    nextId: 4n,
    pinnedIds: [],
    isLoadingFirst: data === undefined && !extra.isError,
  };
}

function listOf(
  positions: ReturnType<typeof makePosition>[],
  showingDemoFallback = false,
): PositionsData {
  return { positions, seededPills: [], showingDemoFallback };
}

/** The page inside the providers and a router that knows the app's paths (for `Link`). */
async function show(
  network: NetworkContextValue = createTestNetwork(),
  ethUsd: number | null = 2000,
) {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <OverviewPage />
        <span data-testid="ready" />
      </>
    ),
  });
  const routeTree = rootRoute.addChildren(
    ['/', '/compare', '/deposit', '/positions', '/settings', '/testnet'].map((path) =>
      createRoute({ getParentRoute: () => rootRoute, path, component: () => null }),
    ),
  );
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <TestProviders network={network} ethUsd={ethUsd ?? undefined}>
      <RouterProvider router={router as never} />
    </TestProviders>,
  );
  await screen.findByTestId('ready');
}

function region(name: string | RegExp) {
  return screen.getByRole('region', { name });
}

function poolRegion() {
  const { token0Symbol, token1Symbol } = sepolia.demoPool;
  return region(`${token0Symbol} / ${token1Symbol} pool`);
}

beforeEach(() => {
  resetLeashStore();
  setWallet();
  setTelemetry(telemetryData());
  setPositions(listOf([]));
  mocks.status = { kind: 'live', tone: 'positive', label: 'Live on-chain' };
  mocks.refreshAll = vi.fn(async () => undefined);
});

afterEach(() => {
  cleanup();
});

describe('static sections', () => {
  test('the hero carries the page heading and the two ways in', async () => {
    await show();
    const hero = region('Your liquidity, on a leash.');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(within(hero).getByRole('heading', { level: 1 })).toBeTruthy();
    expect(within(hero).getByText('Uniswap v4 hook on Unichain')).toBeTruthy();
    expect(within(hero).getByText(/It never swaps, and earns only by beating hold\./)).toBeTruthy();
    expect(
      within(hero).getByRole('link', { name: 'Compare strategies' }).getAttribute('href'),
    ).toBe('/compare');
    expect(within(hero).getByRole('link', { name: 'Open a position' }).getAttribute('href')).toBe(
      '/deposit',
    );
    expect(within(hero).getByText('No wallet needed to look around.')).toBeTruthy();
    expect(within(hero).getByRole('img')).toBeTruthy();
  });

  test('how it works: three cards in order', async () => {
    await show();
    const how = region('How it works');
    expect(
      within(how)
        .getAllByRole('heading', { level: 2 })
        .map((heading) => heading.textContent),
    ).toEqual([
      'You set the rails',
      'The strategy only picks a range',
      'It is paid only for beating "do nothing"',
    ]);
    expect(within(how).getByText(/Never holds or swaps your tokens\./)).toBeTruthy();
    expect(within(how).getByText(/Fee on gains over a hold benchmark, at TWAP\./)).toBeTruthy();
  });
});

describe('pool card', () => {
  test('first read on its way: a loading state, no numbers', async () => {
    setTelemetry(undefined);
    setPositions(undefined);
    await show();
    const pool = poolRegion();
    expect(within(pool).getByRole('status').textContent).toContain(
      'Reading prices from the chain…',
    );
    expect(within(pool).queryByText('Current price')).toBeNull();
    expect(within(pool).queryByRole('heading', { name: 'Price history' })).toBeNull();
  });

  test('the node did not answer and nothing is cached: the offline state', async () => {
    setTelemetry(undefined, { isError: true, error: new Error('fetch failed') });
    mocks.status = { kind: 'offline', tone: 'negative', label: 'Network offline' };
    await show();
    const pool = poolRegion();
    expect(within(pool).getByRole('heading', { name: 'The line went quiet' })).toBeTruthy();
    expect(within(pool).getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(within(pool).getByText('Network offline')).toBeTruthy();
    expect(within(pool).queryByText('Current price')).toBeNull();
  });

  test('a network without contracts: the not-deployed state and no refresh', async () => {
    setTelemetry(undefined);
    setPositions(undefined);
    mocks.status = { kind: 'not-deployed', tone: 'warning', label: 'Not deployed yet' };
    await show(createTestNetwork({ chainId: 130 }));
    const pool = poolRegion();
    expect(within(pool).getByText('Unichain Mainnet is not live yet.')).toBeTruthy();
    expect(within(pool).getByText('Not deployed yet')).toBeTruthy();
    expect(within(pool).queryByRole('status')).toBeNull();
    const refresh = within(pool).getByRole('button', { name: 'Refresh on-chain pool state' });
    expect((refresh as HTMLButtonElement).disabled).toBe(true);
  });

  test('loaded: the header and the four figures come from the manifest and the read', async () => {
    await show();
    const pool = poolRegion();
    const { token0Symbol, token1Symbol } = sepolia.demoPool;
    expect(
      within(pool).getByRole('heading', {
        level: 2,
        name: `${token0Symbol} / ${token1Symbol} pool`,
      }),
    ).toBeTruthy();
    expect(within(pool).getByText('0.30% fee')).toBeTruthy();
    expect(within(pool).getByText('Live on-chain')).toBeTruthy();

    const tiles = ['Current price', 'Average price (TWAP)', 'History recorded', 'On autopilot'].map(
      (label) =>
        (within(pool).getByText(label).parentElement?.textContent ?? '')
          .replace(/\s+/g, ' ')
          .trim(),
    );
    expect(tiles).toHaveLength(4);
    expect(tiles[0]).toContain('Current price');
    expect(tiles[0]).toContain(displayTickPrice(210));
    expect(tiles[0]).toContain(`${token1Symbol} per ${token0Symbol} · tick +210`);
    expect(tiles[1]).toContain('Average price (TWAP)');
    expect(tiles[1]).toContain(displayTickPrice(180));
    expect(tiles[1]).toContain('tick +180 · active');
    expect(tiles[2]).toContain('History recorded');
    expect(tiles[2]).toContain('5');
    expect(tiles[2]).toContain('/ 512');
    expect(tiles[2]).toContain('closed-block prices');
    expect(tiles[3]).toContain('On autopilot');
    expect(tiles[3]).toContain('2');
    expect(tiles[3]).toContain('positions in the auto queue');
  });

  test('the LETH price tile: USD from the pool price with its source, LUSD at $1', async () => {
    await show();
    const pool = poolRegion();
    const { token0Symbol, token1Symbol } = sepolia.demoPool;
    const tile = (
      within(pool).getByText(`${token1Symbol} price`).closest('div')?.textContent ?? ''
    ).replace(/\s+/g, ' ');
    // Latest tick +210: 1 LETH = 1 / 1.0001^210 LUSD.
    const expected = formatUsd(lethUsdAt(210));
    expect(expected).toBe('$0.98');
    expect(tile).toContain(expected);
    expect(tile).toContain(`${token0Symbol} = $1`);
    expect(tile).not.toContain('$2,000');
    expect(within(pool).getByRole('button', { name: `${token1Symbol} price source` })).toBeTruthy();
  });

  test('the LETH price follows the pool, not the ETH/USD feed', async () => {
    setTelemetry(telemetryData({ latestTick: -6932 }));
    await show(undefined, 3500);
    const pool = poolRegion();
    const { token1Symbol } = sepolia.demoPool;
    const tile = within(pool).getByText(`${token1Symbol} price`).closest('div')?.textContent ?? '';
    // 1.0001^-6932 is about 0.5 LETH per LUSD, so about $2 per LETH.
    expect(formatUsd(lethUsdAt(-6932))).toBe('$2.00');
    expect(tile).toContain('$2.00');
    expect(tile).not.toContain('$3,500');
  });

  test('no ETH/USD feed: the pool price still prices LETH', async () => {
    await show(undefined, null);
    const pool = poolRegion();
    const { token1Symbol } = sepolia.demoPool;
    const tile = within(pool).getByText(`${token1Symbol} price`).closest('div')?.textContent ?? '';
    expect(tile).toContain(formatUsd(lethUsdAt(210)));
    expect(tile).not.toContain('—');
  });

  test('no pool price yet: the LETH tile falls back to the average, then a dash', async () => {
    setTelemetry(telemetryData({ latestTick: null }));
    await show();
    const { token1Symbol } = sepolia.demoPool;
    let tile =
      within(poolRegion()).getByText(`${token1Symbol} price`).closest('div')?.textContent ?? '';
    expect(tile).toContain(formatUsd(lethUsdAt(180)));
    cleanup();

    setTelemetry(telemetryData({ latestTick: null, twapTick: null, hasTwap: false }));
    await show();
    tile =
      within(poolRegion()).getByText(`${token1Symbol} price`).closest('div')?.textContent ?? '';
    expect(tile).toContain('—');
    expect(tile).not.toMatch(/\$\d+\.\d\d/);
  });

  test('an average price that is not live yet is called "warming up"', async () => {
    setTelemetry(telemetryData({ hasTwap: false }));
    await show();
    expect(screen.getByText('tick +180 · warming up')).toBeTruthy();
    expect(screen.getByText('Average price (warming up)')).toBeTruthy();
  });

  test('Refresh asks every query again and its icon spins while prices are fetched', async () => {
    setTelemetry(telemetryData(), { isFetching: true });
    await show();
    const refresh = screen.getByRole('button', { name: 'Refresh on-chain pool state' });
    expect(refresh.textContent).toContain('Refresh');
    expect(refresh.querySelector('svg')?.getAttribute('class')).toContain('animate-spin');
    fireEvent.click(refresh);
    expect(mocks.refreshAll).toHaveBeenCalledTimes(1);
  });

  test('the icon is still when nothing is being fetched', async () => {
    await show();
    const refresh = screen.getByRole('button', { name: 'Refresh on-chain pool state' });
    expect(refresh.querySelector('svg')?.getAttribute('class') ?? '').not.toContain('animate-spin');
  });

  test('a failed refresh keeps the figures and the chart on screen', async () => {
    setTelemetry(telemetryData(), { isError: true, error: new Error('fetch failed') });
    mocks.status = { kind: 'offline', tone: 'negative', label: 'Network offline' };
    await show();
    const pool = poolRegion();
    expect(within(pool).getByText('Network offline')).toBeTruthy();
    expect(within(pool).getByText('Current price')).toBeTruthy();
    expect(within(pool).getByRole('img', { name: /^Line chart/ })).toBeTruthy();
    expect(within(pool).queryByRole('heading', { name: 'The line went quiet' })).toBeNull();
  });
});

describe('price chart', () => {
  test('too few prices: an honest empty state with a way out on a testnet', async () => {
    setTelemetry(
      telemetryData({
        observations: [],
        latestTick: null,
        twapTick: null,
        hasTwap: false,
        observationCount: 0,
        autoQueueLength: 0,
      }),
    );
    await show();
    const pool = poolRegion();
    expect(within(pool).getByRole('heading', { name: 'No prices recorded yet' })).toBeTruthy();
    expect(within(pool).getByText(/The first swap in a closed block records one\./)).toBeTruthy();
    expect(within(pool).getByRole('link', { name: 'Make a test swap' }).getAttribute('href')).toBe(
      '/testnet',
    );
    expect(within(pool).queryByRole('img', { name: /chart/i })).toBeNull();
    expect(within(pool).queryByRole('slider')).toBeNull();
    // The tiles say there is no price instead of inventing one: current, average and LETH price
    // (no tick, so LETH has no USD price even with ETH/USD seeded).
    expect(within(pool).getAllByText('—')).toHaveLength(3);
  });

  test('one price only is drawn as a single point', async () => {
    setTelemetry(
      telemetryData({
        observations: [{ timestamp: T0, tick: 30, feeGrowth0X64: 0n, feeGrowth1X64: 0n }],
        latestTick: 30,
        twapTick: 30,
        hasTwap: false,
        observationCount: 1,
      }),
    );
    await show();
    const chart = screen.getByRole('img', { name: /^Chart of the only closing price/ });
    expect(chart.querySelectorAll('circle')).toHaveLength(1);
    expect(chart.querySelector('polyline')).toBeNull();
    expect(screen.getByText(/The only price so far\./)).toBeTruthy();
  });

  test('draws the range, the average price and the price path, and says so in words', async () => {
    await show();
    const chart = screen.getByRole('img', { name: /^Line chart/ });
    expect(chart.getAttribute('aria-label')).toBe(
      'Line chart of the last 5 closing prices. Price rose from tick +30 to +210 and closed outside the −120 to +120 range in 3 of 5 blocks. The average price sits at tick +180.',
    );
    expect(chart.getAttribute('viewBox')).toBe('0 0 760 280');
    expect(chart.querySelectorAll('circle')).toHaveLength(5);
    expect(chart.querySelector('polyline')?.getAttribute('points')?.split(' ')).toHaveLength(5);
    expect(chart.querySelector('rect')).toBeTruthy();
    const labels = [...chart.querySelectorAll('text')].map((text) => text.textContent);
    expect(labels.slice(0, 5)).toHaveLength(5);
    expect(labels.slice(5)).toEqual([
      `#1 · ${formatTimestamp(T0)}`,
      `#3 · ${formatTimestamp(T0 + 2)}`,
      `#5 · ${formatTimestamp(T0 + 4)}`,
    ]);

    const legend = screen.getByRole('list', { name: 'Chart legend' });
    expect(
      within(legend)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Price',
      'Average price',
      'Range you are comparing (−120 to +120)',
      'Outside range',
    ]);
    expect(screen.getByText('All 5 prices.')).toBeTruthy();
  });

  test('the band follows the range being compared on the Compare screen', async () => {
    updateSandbox({ tickLower: 60, tickUpper: 300 });
    await show();
    expect(screen.getByText('Range you are comparing (+60 to +300)')).toBeTruthy();
    const chart = screen.getByRole('img', { name: /^Line chart/ });
    expect(chart.getAttribute('aria-label')).toContain(
      'closed outside the +60 to +300 range in 2 of 5 blocks',
    );
    expect(screen.getByText('In range')).toBeTruthy();
  });

  test('the one-second sentence is only for Unichain', async () => {
    await show(createTestNetwork({ chainId: 31337, isReady: true }));
    expect(document.body.textContent).not.toContain('On Unichain');
  });

  test('the readout starts on the latest price', async () => {
    await show();
    expect(
      screen.getByText(`#5 · ${formatTimestamp(T0 + 4)} · tick +210 · ${displayTickPrice(210)}`),
    ).toBeTruthy();
    expect(screen.getByText('Out of range')).toBeTruthy();
    const picker = screen.getByRole('slider', { name: 'Inspect a recorded price' });
    expect((picker as HTMLInputElement).value).toBe('4');
    expect(picker.getAttribute('aria-valuetext')).toBe(
      `Price 5, ${formatTimestamp(T0 + 4)}: tick +210, price ${displayTickPrice(210)}, out of range.`,
    );
  });

  test('the keyboard picker moves the readout to another price', async () => {
    await show();
    const picker = screen.getByRole('slider', { name: 'Inspect a recorded price' });
    fireEvent.change(picker, { target: { value: '1' } });
    expect(
      screen.getByText(`#2 · ${formatTimestamp(T0 + 1)} · tick +90 · ${displayTickPrice(90)}`),
    ).toBeTruthy();
    expect(screen.getByText('In range')).toBeTruthy();
    expect(picker.getAttribute('aria-valuetext')).toBe(
      `Price 2, ${formatTimestamp(T0 + 1)}: tick +90, price ${displayTickPrice(90)}, in range.`,
    );
  });

  test('hovering inspects the nearest price; leaving with the mouse returns to the latest', async () => {
    await show();
    const picker = screen.getByRole('slider', { name: 'Inspect a recorded price' });
    const box = picker.parentElement as HTMLElement;
    box.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 760,
        height: 280,
        right: 760,
        bottom: 280,
        x: 0,
        y: 0,
      }) as DOMRect;

    fireEvent.pointerMove(box, { clientX: 60, pointerType: 'mouse' });
    expect(
      screen.getByText(`#1 · ${formatTimestamp(T0)} · tick +30 · ${displayTickPrice(30)}`),
    ).toBeTruthy();
    expect((picker as HTMLInputElement).value).toBe('0');

    fireEvent.pointerLeave(box, { pointerType: 'mouse' });
    expect(
      screen.getByText(`#5 · ${formatTimestamp(T0 + 4)} · tick +210 · ${displayTickPrice(210)}`),
    ).toBeTruthy();
  });

  test('a new price puts the readout back on the latest', async () => {
    await show();
    const picker = screen.getByRole('slider', { name: 'Inspect a recorded price' });
    fireEvent.change(picker, { target: { value: '0' } });
    expect(
      screen.getByText(`#1 · ${formatTimestamp(T0)} · tick +30 · ${displayTickPrice(30)}`),
    ).toBeTruthy();

    const next = telemetryData();
    next.observations = [
      ...next.observations,
      { timestamp: T0 + 5, tick: 0, feeGrowth0X64: 0n, feeGrowth1X64: 0n },
    ];
    next.observationCount = 6;
    next.latestTick = 0;
    setTelemetry(next);
    // Any store change re-renders the card, which then reads the new telemetry.
    act(() => {
      updateSandbox({ tickLower: -180 });
    });
    expect(
      screen.getByText(`#6 · ${formatTimestamp(T0 + 5)} · tick 0 · ${displayTickPrice(0)}`),
    ).toBeTruthy();
    expect((picker as HTMLInputElement).value).toBe('5');
  });

  test('the raw numbers are a table, newest first', async () => {
    await show();
    expect(screen.getByText('Raw numbers')).toBeTruthy();
    const table = screen.getByRole('table', { name: 'Recorded prices, newest first' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Observation', 'Time', 'Tick', 'Price']);
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(5);
    expect(
      within(rows[0] as HTMLElement)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['#5', formatTimestamp(T0 + 4), '+210', displayTickPrice(210)]);
    expect(
      within(rows[4] as HTMLElement)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['#1', formatTimestamp(T0), '+30', displayTickPrice(30)]);
  });
});

describe('positions summary', () => {
  test('loading', async () => {
    setPositions(undefined);
    await show();
    const card = region('Positions in this pool');
    expect(within(card).getByRole('status').textContent).toContain(
      'Reading positions from the chain…',
    );
  });

  test('empty: the "nothing yet" state with its two ways to start', async () => {
    await show();
    const card = region('Positions in this pool');
    expect(within(card).getByRole('heading', { name: 'Nothing on the leash yet' })).toBeTruthy();
    expect(
      within(card).getByRole('link', { name: 'Compare strategies' }).getAttribute('href'),
    ).toBe('/compare');
  });

  test('error with nothing to show', async () => {
    setPositions(undefined, { isError: true, error: new Error('fetch failed') });
    await show();
    const card = region('Positions in this pool');
    expect(within(card).getByRole('alert')).toBeTruthy();
    expect(within(card).queryByRole('status')).toBeNull();
  });

  test('prices unreachable counts as an error here too, not as loading for ever', async () => {
    setTelemetry(undefined, { isError: true, error: new Error('fetch failed') });
    setPositions(undefined);
    await show();
    const card = region('Positions in this pool');
    expect(within(card).getByRole('alert')).toBeTruthy();
    expect(within(card).queryByRole('status')).toBeNull();
  });

  test('a network without contracts says so in one line', async () => {
    setTelemetry(undefined);
    setPositions(undefined);
    await show(createTestNetwork({ chainId: 130 }));
    const card = region('Positions in this pool');
    expect(within(card).getByText('No contracts on Unichain Mainnet yet.')).toBeTruthy();
    expect(within(card).queryByText(/opened so far/)).toBeNull();
  });

  test('no wallet: the read-only live positions, each with its owner, linking to My positions', async () => {
    setPositions(
      listOf(
        [
          makePosition({
            id: 12n,
            owner: STRANGER,
            strategy: sepolia.strategies.trailing,
            autoRebalance: true,
            actualValue: 1_008n * ONE,
            benchValue: 1_000n * ONE,
          }),
          makePosition({ id: 11n, owner: STRANGER, strategy: sepolia.strategies.hold }),
        ],
        true,
      ),
    );
    await show();
    const card = region('Positions in this pool');
    const rows = within(card).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    const first = within(rows[0] as HTMLElement).getByRole('link');
    expect(first.getAttribute('href')).toBe('/positions');
    expect(first.textContent).toContain('#12 · TrailingRange');
    expect(first.textContent).toContain(`${shortAddress(STRANGER)} · on autopilot`);
    expect(first.textContent).toContain('+0.80%');
    // 1,008 LETH at the pool price (tick +210), not at ETH/USD.
    expect(first.textContent).toContain(formatUsd(1_008 * lethUsdAt(210)));
    expect(first.textContent).toContain('$987.05');
    expect(first.textContent).not.toContain('$2M');
    expect(rows[1]?.textContent).toContain('#11 · Hold');
    expect(rows[1]?.textContent).toContain(`${shortAddress(STRANGER)} · manual`);
    expect(rows[1]?.textContent).toContain('0.00%');
    expect(within(card).queryByText(/Yours ·/)).toBeNull();
    expect(within(card).getByRole('link', { name: 'Manage positions' }).getAttribute('href')).toBe(
      '/positions',
    );
    expect(within(card).getByText('3 opened so far')).toBeTruthy();
  });

  test('connected: your positions are marked as yours', async () => {
    setWallet({ status: 'connected', isConnected: true, address: OWNER, chainId: 1301 });
    setPositions(
      listOf([
        makePosition({ id: 14n, strategy: sepolia.strategies.volatility, autoRebalance: true }),
        makePosition({
          id: 13n,
          strategy: sepolia.strategies.trailing,
          actualValue: 990n * ONE,
          benchValue: 1_000n * ONE,
        }),
      ]),
    );
    await show();
    const card = region('Positions in this pool');
    const rows = within(card).getAllByRole('listitem');
    expect(rows[0]?.textContent).toContain('#14 · VolatilityWidth');
    expect(rows[0]?.textContent).toContain('Yours · on autopilot');
    expect(rows[1]?.textContent).toContain('Yours · manual');
    expect(rows[1]?.textContent).toContain('−1.00%');
  });

  test('a long list shows the first five and says how many more there are', async () => {
    setPositions(listOf([9n, 8n, 7n, 6n, 5n, 4n, 3n].map((id) => makePosition({ id }))));
    await show();
    const card = region('Positions in this pool');
    expect(within(card).getAllByRole('listitem')).toHaveLength(5);
    expect(within(card).getByText('+2 more')).toBeTruthy();
  });
});

describe('contracts', () => {
  test('seven contracts from the manifest, each linked to the explorer in a new tab', async () => {
    await show();
    const card = region('Verified contracts');
    expect(within(card).getByText('Source on Uniscan (Sepolia)')).toBeTruthy();
    const links = within(card).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(
      [
        sepolia.leashHook,
        sepolia.backtester,
        sepolia.poolManager,
        sepolia.strategies.hold,
        sepolia.strategies.trailing,
        sepolia.strategies.volatility,
        sepolia.swapRouter,
      ].map((address) => `${sepolia.explorerUrl}/address/${address}`),
    );
    for (const link of links) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    }
    expect(links[0]?.textContent).toContain('LeashHook');
    expect(links[0]?.textContent).toContain(shortAddress(sepolia.leashHook));
    expect(links[6]?.textContent).toContain('Demo swap router');
  });

  test('a contract that is not deployed says so instead of linking to nothing', async () => {
    setTelemetry(undefined);
    setPositions(undefined);
    await show(createTestNetwork({ chainId: 130 }));
    const card = region('Verified contracts');
    expect(within(card).getByText('Source on Uniscan (Mainnet)')).toBeTruthy();
    expect(within(card).getAllByText('Not deployed')).toHaveLength(6);
    expect(within(card).getAllByRole('link')).toHaveLength(1);
  });

  test('a network without an explorer lists the addresses as plain text', async () => {
    const manifest = { ...sepolia, explorerUrl: '' };
    await show(createTestNetwork({ manifest }));
    const card = region('Contracts');
    expect(within(card).queryAllByRole('link')).toHaveLength(0);
    expect(within(card).getAllByRole('listitem')).toHaveLength(7);
    expect(within(card).getByText(shortAddress(sepolia.leashHook))).toBeTruthy();
    expect(within(card).getByText(/No block explorer on /)).toBeTruthy();
  });
});
