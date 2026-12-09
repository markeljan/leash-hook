import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  type ContractCall,
  IDLE_TX,
  type PositionsData,
  type RunTransactionOptions,
  type TxResult,
  type TxState,
} from '../../data';
import { createTestNetwork, TestProviders } from '../../data/testing/testNetwork';
import { DEPLOYMENTS } from '../../generated/deployments';
import type { NetworkContextValue } from '../../hooks/useNetwork';
import { PositionsPage } from '../../pages/Positions';
import { getLeashState, pinScopeOf, resetLeashStore } from '../../state';
import type { Wallet } from '../../wallet';
import { makePosition, OWNER, STRANGER } from './testing';

const ONE = 10n ** 18n;
const manifest = DEPLOYMENTS[1301];
const scope = pinScopeOf(manifest);

const mocks = vi.hoisted(() => ({
  wallet: null as unknown,
  positions: null as unknown,
  telemetry: null as unknown,
  fees: null as unknown,
  txState: null as unknown,
  run: null as unknown,
  reset: null as unknown,
}));

vi.mock('../../wallet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../wallet')>()),
  useWallet: () => mocks.wallet,
}));

// useTokenPrices (behind <Usd>) reads the pool tick through this module directly, so the same
// telemetry mock prices LETH there too.
vi.mock('../../data/useTelemetry', () => ({
  useTelemetry: () => mocks.telemetry,
}));

vi.mock('../../data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data')>()),
  usePositions: () => mocks.positions,
  useTelemetry: () => mocks.telemetry,
  useAuthorFees: () => mocks.fees,
  useTransaction: () => {
    const state = mocks.txState as TxState;
    return {
      state,
      isRunning: state.phase === 'running',
      run: mocks.run,
      reset: mocks.reset,
    };
  },
}));

type Run = (options: RunTransactionOptions) => Promise<TxResult>;
let run: ReturnType<typeof vi.fn<Run>>;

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

function connectAs(address: string, chainId = 1301) {
  setWallet({
    status: 'connected',
    isConnected: true,
    address: address as Wallet['address'],
    chainId,
  });
}

function setPositions(
  data: PositionsData | undefined,
  extra: { isError?: boolean; pinnedIds?: bigint[]; nextId?: bigint | null } = {},
) {
  mocks.positions = {
    data,
    isError: extra.isError ?? false,
    nextId: extra.nextId === undefined ? 9n : extra.nextId,
    pinnedIds: extra.pinnedIds ?? [],
    isLoadingFirst: data === undefined && !extra.isError,
  };
}

function listOf(...positions: ReturnType<typeof makePosition>[]): PositionsData {
  return {
    positions,
    seededPills: positions.map((p) => ({
      id: p.id,
      strategy: p.strategy,
      autoRebalance: p.autoRebalance,
      rebalanced: false,
    })),
    showingDemoFallback: false,
  };
}

/** The page inside the providers and a router that knows the app's paths (for `Link`). */
async function show(
  network: NetworkContextValue = createTestNetwork(),
  ethUsd: number | null = 2000,
) {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <PositionsPage />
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
    <TestProviders network={network} ethUsd={ethUsd ?? undefined}>
      <RouterProvider router={router as never} />
    </TestProviders>,
  );
  await screen.findByTestId('ready');
}

/** The single contract call of the run the page started last. */
function lastCall(): { key: string | undefined; call: ContractCall } {
  const options = run.mock.calls.at(-1)?.[0];
  if (!options) throw new Error('no run was started');
  expect(options.steps).toHaveLength(1);
  return { key: options.key, call: options.steps[0]?.call as ContractCall };
}

function card(id: bigint) {
  return screen.getByRole('article', { name: `Position #${id.toString()}` });
}

beforeEach(() => {
  resetLeashStore();
  setWallet();
  setPositions(undefined);
  mocks.telemetry = { data: { latestTick: 30, nextId: 9n }, isError: false, isFetching: false };
  mocks.fees = { data: undefined, isError: false };
  mocks.txState = IDLE_TX;
  run = vi.fn<Run>(async () => ({ ok: false, error: { kind: 'rejected' } as never }));
  mocks.run = run;
  mocks.reset = vi.fn();
  // happy-dom has no showModal: the native dialog is opened by attribute instead.
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
  }
});

afterEach(() => {
  cleanup();
});

describe('list states', () => {
  test('the page header, the lookup form and the fee vault are always there', async () => {
    await show();
    expect(screen.getByRole('heading', { level: 1, name: 'My positions' })).toBeTruthy();
    expect(screen.getByLabelText('Find a position by number')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Strategy author fees' })).toBeTruthy();
  });

  test('loading: skeletons with a spoken label; plain quick picks meanwhile', async () => {
    setPositions(undefined, { nextId: 3n });
    await show();
    expect(screen.getByText('Reading positions from the chain…')).toBeTruthy();
    expect(screen.queryByRole('article')).toBeNull();
    const picks = screen.getByRole('group', { name: 'Showing' });
    expect(within(picks).getAllByRole('button')).toHaveLength(2);
  });

  test('error with nothing cached: the offline state', async () => {
    setPositions(undefined, { isError: true });
    await show();
    expect(screen.getByRole('heading', { name: 'The line went quiet' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  test('the price feed failed before the list could start: the offline state too', async () => {
    setPositions(undefined, { nextId: null });
    mocks.telemetry = { data: undefined, isError: true, isFetching: false };
    await show();
    expect(screen.getByRole('heading', { name: 'The line went quiet' })).toBeTruthy();
  });

  test('a network without contracts: the not-deployed state, and nothing to claim', async () => {
    setPositions(undefined);
    await show(createTestNetwork({ chainId: 130 }));
    expect(screen.getByText('Unichain Mainnet is not live yet.')).toBeTruthy();
    expect(screen.queryByText('Reading positions from the chain…')).toBeNull();
    expect(screen.queryByText('No wallet connected.')).toBeNull();
    for (const button of screen.getAllByRole('button', { name: 'Not live on this network' })) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }
  });

  test('empty: the way out to Compare and Open a position', async () => {
    setPositions({ positions: [], seededPills: [], showingDemoFallback: false });
    await show();
    expect(screen.getByRole('heading', { name: 'Nothing on the leash yet' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Compare strategies' })).toBeTruthy();
  });

  test('empty because the pinned number does not exist: says so and offers to clear the pin', async () => {
    setPositions(
      { positions: [], seededPills: [], showingDemoFallback: false },
      { pinnedIds: [99n] },
    );
    await show();
    expect(screen.getByRole('heading', { name: 'No live position with that number' })).toBeTruthy();
    expect(screen.getByText('not found')).toBeTruthy();
  });

  test('no wallet: the designed notice, next to the list', async () => {
    setPositions(listOf(makePosition()));
    await show();
    expect(screen.getByText('No wallet connected.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Connect wallet' })).toBeTruthy();
  });

  test('wallet on another chain: the notice, and actions stay enabled', async () => {
    connectAs(OWNER, 130);
    setPositions(listOf(makePosition()));
    await show();
    expect(screen.getByText('Your wallet is on chain 130.')).toBeTruthy();
    const button = within(card(7n)).getByRole('button', { name: /Rebalance now/ });
    expect((button as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('your own position', () => {
  test('the full card: chips, tiles, guardrails and every action', async () => {
    connectAs(OWNER);
    setPositions(
      listOf(
        makePosition({
          autoRebalance: true,
          tickLower: 240,
          tickUpper: 600,
          actualValue: 5n * ONE + ONE / 50n,
          idle1: ONE / 2n,
        }),
      ),
    );
    await show();
    const own = within(card(7n));
    expect(own.getByText('On autopilot')).toBeTruthy();
    expect(own.getByText('Yours')).toBeTruthy();
    expect(own.getByText('Moved on its own. In position.')).toBeTruthy();
    expect(own.getByText('Range now')).toBeTruthy();
    expect(own.getByText('+240 to +600')).toBeTruthy();
    expect(own.getByText('Benchmark (did nothing)')).toBeTruthy();
    expect(own.getByText('−180 to +180')).toBeTruthy();
    expect(own.getByText('0 of 5 moves used today')).toBeTruthy();
    expect(own.getByText('Idle: 0 LUSD · 0.50 LETH')).toBeTruthy();
    expect(own.getByText('Worth vs benchmark (LETH)')).toBeTruthy();
    expect(own.getByText('+0.40% (+40.0 bps)')).toBeTruthy();
    expect(own.getByText('+0.02000 LETH')).toBeTruthy();
    expect(own.getByText('Strategy fee (10%): 0.00200 LETH')).toBeTruthy();
    const rules = own.getByRole('list', { name: 'Your guardrails' });
    expect(
      within(rules)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      'Width 180 to 900',
      'Shift up to 300',
      '5 moves a day',
      'At least 35% working',
      'Within 250 of average price',
    ]);
    expect(
      own.getByRole('img', {
        name: 'The benchmark range is −180 to +180. The strategy has moved your range to +240 to +600. The current price, tick +30, is below your range.',
      }),
    ).toBeTruthy();
    for (const name of [
      /Rebalance now/,
      /Pause autopilot/,
      /Edit guardrails/,
      /Switch strategy/,
      /^Withdraw/,
    ]) {
      expect(own.getByRole('button', { name })).toBeTruthy();
    }
    // Nothing above belongs to anyone else: no owner note, no fallback sentence.
    expect(screen.queryByText(/Only the owner can change/)).toBeNull();
  });

  test('Rebalance now starts poke(id); it is the main button only when a move is ready', async () => {
    connectAs(OWNER);
    setPositions(
      listOf(
        makePosition({
          preview: { status: 'ready', move: true, allowed: true, newLower: -60, newUpper: 300 },
        }),
      ),
    );
    await show();
    const own = within(card(7n));
    expect(own.getByText('A move is ready: −60 to +300')).toBeTruthy();
    const button = own.getByRole('button', { name: /Rebalance now/ });
    expect(button.className).toContain('bg-lime');
    fireEvent.click(button);
    const { key, call } = lastCall();
    expect(key).toBe('poke-7');
    expect(call.address).toBe(manifest.leashHook);
    expect(call.functionName).toBe('poke');
    expect(call.args).toEqual([7n]);
  });

  test('nothing to do: Rebalance now is a plain button and still enabled', async () => {
    connectAs(OWNER);
    setPositions(listOf(makePosition()));
    await show();
    const button = within(card(7n)).getByRole('button', { name: /Rebalance now/ });
    expect(button.className).not.toContain('bg-lime');
    expect((button as HTMLButtonElement).disabled).toBe(false);
    expect(within(card(7n)).getByText('No move needed')).toBeTruthy();
  });

  test('a move blocked by the rules: said on the chip and under the track', async () => {
    connectAs(OWNER);
    setPositions(
      listOf(
        makePosition({
          preview: { status: 'ready', move: true, allowed: false, newLower: -60, newUpper: 300 },
        }),
      ),
    );
    await show();
    const own = within(card(7n));
    expect(own.getByText('Blocked by your rules: −60 to +300')).toBeTruthy();
    expect(own.queryByText(/do not allow that move/)).toBeNull();
    expect(own.getByRole('button', { name: /Rebalance now/ }).className).not.toContain('bg-lime');
  });

  test('waiting for a closed block', async () => {
    connectAs(OWNER);
    setPositions(listOf(makePosition({ preview: { status: 'no_closed_block' } })));
    await show();
    const own = within(card(7n));
    expect(own.getByText('Waiting for a closed block')).toBeTruthy();
    expect(own.getByText('Swap once more, then retry.')).toBeTruthy();
  });

  test('Pause autopilot and Turn on autopilot send the opposite of the current state', async () => {
    connectAs(OWNER);
    setPositions(listOf(makePosition({ id: 7n, autoRebalance: true }), makePosition({ id: 8n })));
    await show();
    fireEvent.click(within(card(7n)).getByRole('button', { name: /Pause autopilot/ }));
    expect(lastCall().call.args).toEqual([7n, false]);
    expect(lastCall().key).toBe('auto-7');
    fireEvent.click(within(card(8n)).getByRole('button', { name: /Turn on autopilot/ }));
    expect(lastCall().call.functionName).toBe('setAutoRebalance');
    expect(lastCall().call.args).toEqual([8n, true]);
  });

  test('while any position action runs, every button of the screen is held', async () => {
    connectAs(OWNER);
    setPositions(listOf(makePosition({ id: 7n }), makePosition({ id: 8n })));
    mocks.fees = { data: { owed0: ONE, owed1: ONE }, isError: false };
    mocks.txState = {
      ...IDLE_TX,
      phase: 'running',
      stage: 'wallet',
      key: 'poke-7',
      steps: [
        {
          id: 'poke',
          label: 'Rebalance position #7',
          doneLabel: 'x',
          status: 'wallet',
          hash: null,
        },
      ],
      activeIndex: 0,
    } satisfies TxState;
    await show();
    const running = within(card(7n)).getByRole('button', { name: /Waiting for wallet/ });
    expect(running.getAttribute('aria-busy')).toBe('true');
    for (const name of [/Turn on autopilot/, /Edit guardrails/, /Switch strategy/, /^Withdraw/]) {
      expect((within(card(7n)).getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(
        true,
      );
    }
    expect(
      (within(card(8n)).getByRole('button', { name: /Rebalance now/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    for (const button of screen.getAllByRole('button', { name: /^Claim / })) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
    }
    // The steps are drawn in the card that started the run, not in the other one.
    expect(within(card(7n)).getByRole('list', { name: 'Transaction progress' })).toBeTruthy();
    expect(within(card(8n)).queryByRole('list', { name: 'Transaction progress' })).toBeNull();
  });

  test('a failed action is explained in its card', async () => {
    connectAs(OWNER);
    setPositions(listOf(makePosition()));
    mocks.txState = {
      ...IDLE_TX,
      phase: 'error',
      key: 'poke-7',
      error: {
        kind: 'contract',
        title: 'Nothing to do right now.',
        detail: 'The position is already where its strategy wants it.',
        code: 'NothingToDo',
        raw: 'NothingToDo',
      },
    } as TxState;
    await show();
    expect(within(card(7n)).getByText('Nothing to do right now.')).toBeTruthy();
    expect(within(card(7n)).getByText('NothingToDo')).toBeTruthy();
  });

  test('a confirmed action is confirmed in its card', async () => {
    connectAs(OWNER);
    setPositions(listOf(makePosition()));
    mocks.txState = {
      ...IDLE_TX,
      phase: 'success',
      key: 'rails-7',
      successMessage: 'New guardrails saved for position #7.',
    } as TxState;
    await show();
    expect(within(card(7n)).getByText('New guardrails saved for position #7.')).toBeTruthy();
  });

  test('a withdrawal is confirmed above the list, where the card used to be', async () => {
    connectAs(OWNER);
    setPositions(listOf(makePosition({ id: 8n })));
    mocks.txState = {
      ...IDLE_TX,
      phase: 'success',
      key: 'withdraw-7',
      successMessage: 'Position #7 was withdrawn to your wallet.',
    } as TxState;
    await show();
    expect(screen.getByText('Position #7 was withdrawn to your wallet.')).toBeTruthy();
  });
});

describe("somebody else's position", () => {
  test('the compact card: owner, one summary line, only Rebalance now', async () => {
    connectAs(STRANGER);
    setPositions(listOf(makePosition()));
    await show();
    const other = within(card(7n));
    expect(other.getByText('Owner')).toBeTruthy();
    expect(other.getByText('0x0000…00A1')).toBeTruthy();
    expect(other.getByText('Manual')).toBeTruthy();
    expect(
      other.getByText('Range −180 to +180 · worth 5.0000 vs 5.0000 LETH · no move needed'),
    ).toBeTruthy();
    expect(other.getByRole('button', { name: /Rebalance now/ })).toBeTruthy();
    for (const name of [/autopilot/, /Edit guardrails/, /Switch strategy/, /^Withdraw/]) {
      expect(other.queryByRole('button', { name })).toBeNull();
    }
    // The figures are still there, behind the disclosure.
    expect(other.getByRole('list', { name: 'Guardrails' })).toBeTruthy();
    expect(other.getByRole('group').hasAttribute('open')).toBe(false);
  });

  test('anyone can rebalance it: poke(id)', async () => {
    connectAs(STRANGER);
    setPositions(listOf(makePosition()));
    await show();
    fireEvent.click(within(card(7n)).getByRole('button', { name: /Rebalance now/ }));
    expect(lastCall().call.functionName).toBe('poke');
    expect(lastCall().call.args).toEqual([7n]);
  });

  test('the read-only list: says whose these are, details on show', async () => {
    setPositions({ ...listOf(makePosition()), showingDemoFallback: true });
    await show();
    expect(screen.getByText('Read-only')).toBeTruthy();
    expect(screen.getByText(/None are yours\./)).toBeTruthy();
    expect(screen.getByText(/best against the benchmark first/)).toBeTruthy();
    expect(within(card(7n)).getByRole('group').hasAttribute('open')).toBe(true);
  });

  test('the read-only list for a connected wallet with nothing of its own', async () => {
    connectAs(STRANGER);
    setPositions({ ...listOf(makePosition()), showingDemoFallback: true });
    await show();
    expect(screen.getByText(/No position of yours yet\./)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open a position' })).toBeTruthy();
  });
});

describe('lookup and pins', () => {
  test('a number is pinned to the top and the field is cleared', async () => {
    setPositions(listOf(makePosition()));
    await show();
    const input = screen.getByLabelText('Find a position by number') as HTMLInputElement;
    fireEvent.change(input, { target: { value: ' 12 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));
    expect(getLeashState().pinScope).toBe(scope);
    expect(getLeashState().pinnedIds).toEqual([12n]);
    expect(input.value).toBe('');
  });

  test('what is not a position number is refused with the reason, until the next keystroke', async () => {
    setPositions(listOf(makePosition()));
    await show();
    const input = screen.getByLabelText('Find a position by number') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));
    expect(screen.getByText('Enter a whole position number, for example 1.')).toBeTruthy();
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement).toBe(input);
    expect(getLeashState().pinnedIds).toEqual([]);

    fireEvent.change(input, { target: { value: '0' } });
    expect(screen.queryByText('Enter a whole position number, for example 1.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Look up' }));
    expect(screen.getByText('Position numbers start at 1.')).toBeTruthy();
  });

  test('pills: pressed means shown; pressing one pins it; Clear pins only with pins', async () => {
    const shown = makePosition({ id: 7n, autoRebalance: true });
    setPositions({
      positions: [shown],
      seededPills: [
        { id: 5n, strategy: shown.strategy, autoRebalance: false, rebalanced: false },
        { id: 7n, strategy: shown.strategy, autoRebalance: true, rebalanced: false },
      ],
      showingDemoFallback: false,
    });
    await show();
    const group = within(screen.getByRole('group', { name: 'Showing' }));
    const [five, seven] = group.getAllByRole('button');
    expect(five?.getAttribute('aria-pressed')).toBe('false');
    expect(seven?.getAttribute('aria-pressed')).toBe('true');
    expect(within(seven as HTMLElement).getByText('Auto')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Clear pins' })).toBeNull();
    fireEvent.click(five as HTMLElement);
    expect(getLeashState().pinnedIds).toEqual([5n]);
  });

  test('Clear pins takes every pin off', async () => {
    setPositions(listOf(makePosition()), { pinnedIds: [7n] });
    await show();
    expect(screen.getByText('pinned')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear pins' }));
    expect(getLeashState().pinnedIds).toEqual([]);
  });
});

describe('dialogs', () => {
  test('Edit guardrails: starts from the position, refuses rules its range does not fit, then sends setGuardrails', async () => {
    connectAs(OWNER);
    const position = makePosition();
    setPositions(listOf(position));
    await show();
    fireEvent.click(within(card(7n)).getByRole('button', { name: /Edit guardrails/ }));
    const dialog = within(screen.getByRole('dialog', { name: 'Edit guardrails' }));
    expect(dialog.getByText(/Position #7/)).toBeTruthy();
    expect(dialog.getByText('Your range is −180 to +180 right now, 360 ticks wide.')).toBeTruthy();
    const field = (label: string) => dialog.getByLabelText(label) as HTMLInputElement;
    expect(field('Narrowest range').value).toBe('180');
    expect(field('Widest range').value).toBe('900');
    expect(field('Biggest shift per move').value).toBe('300');
    expect(field('Moves per day').value).toBe('5');
    expect(field('Keep working, at least').value).toBe('35');
    expect(field('Near the average price').value).toBe('250');

    // The widest range below the current width: the exact legacy messages, and no run.
    fireEvent.change(field('Widest range'), { target: { value: '240' } });
    expect(dialog.getByText('Range width (360) must stay within [180, 240].')).toBeTruthy();
    fireEvent.change(field('Narrowest range'), { target: { value: '7' } });
    expect(dialog.getByText('Must be an integer in [60, 1,774,440].')).toBeTruthy();
    expect(field('Narrowest range').getAttribute('aria-invalid')).toBe('true');
    fireEvent.click(dialog.getByRole('button', { name: 'Save guardrails' }));
    expect(run).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field('Narrowest range'));

    // A cleared field counts as 0, as before.
    fireEvent.change(field('Moves per day'), { target: { value: '' } });
    fireEvent.change(field('Narrowest range'), { target: { value: '120' } });
    fireEvent.change(field('Widest range'), { target: { value: '1200' } });
    fireEvent.change(field('Keep working, at least'), { target: { value: '42.5' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Save guardrails' }));
    const { key, call } = lastCall();
    expect(key).toBe('rails-7');
    expect(call.functionName).toBe('setGuardrails');
    expect(call.args).toEqual([
      7n,
      {
        minWidth: 120,
        maxWidth: 1200,
        maxDrift: 300,
        maxMovesPerDay: 0,
        minDeployedBps: 4250,
        maxTwapDeviation: 250,
      },
    ]);
  });

  test('Edit guardrails: the percent field keeps the exact legacy message', async () => {
    connectAs(OWNER);
    setPositions(listOf(makePosition()));
    await show();
    fireEvent.click(within(card(7n)).getByRole('button', { name: /Edit guardrails/ }));
    const dialog = within(screen.getByRole('dialog', { name: 'Edit guardrails' }));
    fireEvent.change(dialog.getByLabelText('Keep working, at least'), { target: { value: '101' } });
    expect(dialog.getByText('Must be between 0 and 10,000 bps (100%).')).toBeTruthy();
  });

  test('Switch strategy: preselects the first other strategy, the current one cannot be chosen, sends migrate', async () => {
    connectAs(OWNER);
    const position = makePosition({
      strategy: manifest.strategies.hold,
      actualValue: 5n * ONE + ONE / 50n,
    });
    setPositions(listOf(position));
    await show();
    fireEvent.click(within(card(7n)).getByRole('button', { name: /Switch strategy/ }));
    const dialog = within(screen.getByRole('dialog', { name: 'Switch strategy' }));
    const radios = dialog.getAllByRole('radio');
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
    expect((radios[0] as HTMLButtonElement).disabled).toBe(true);
    expect(within(radios[0] as HTMLElement).getByText('Current')).toBeTruthy();
    expect(dialog.getByText('Never moves. The passive control group.')).toBeTruthy();
    expect(dialog.getByText('Follows the price when it leaves your range.')).toBeTruthy();
    expect(dialog.getByText('Tighter in calm markets, wider in choppy ones.')).toBeTruthy();
    expect(dialog.getByText('Gain above benchmark so far')).toBeTruthy();
    expect(dialog.getByText('+0.02000 LETH')).toBeTruthy();
    expect(dialog.getByText('Fee to Hold (10%)')).toBeTruthy();

    fireEvent.click(radios[2] as HTMLElement);
    fireEvent.click(dialog.getByRole('button', { name: 'Settle and switch' }));
    const { key, call } = lastCall();
    expect(key).toBe('migrate-7');
    expect(call.functionName).toBe('migrate');
    expect(call.args).toEqual([7n, manifest.strategies.volatility]);
  });

  test('Withdraw: asks first, focus on the safe button, sends withdraw', async () => {
    connectAs(OWNER);
    setPositions(listOf(makePosition({ actualValue: 5n * ONE + ONE / 50n, perfFeeBps: 1_500 })));
    await show();
    fireEvent.click(within(card(7n)).getByRole('button', { name: /^Withdraw/ }));
    const dialog = within(screen.getByRole('alertdialog', { name: 'Withdraw position #7?' }));
    expect(dialog.getByText('Worth about')).toBeTruthy();
    expect(dialog.getByText('5.0200 LETH')).toBeTruthy();
    expect(dialog.getByText('Strategy fee (15% of gain)')).toBeTruthy();
    expect(dialog.getByText('0.00300 LETH')).toBeTruthy();
    expect(dialog.getByText('5.0170 LETH')).toBeTruthy();
    expect(dialog.getByText(/Paid out as LUSD and LETH\./)).toBeTruthy();
    expect(run).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole('button', { name: 'Yes, withdraw' }));
    const { key, call } = lastCall();
    expect(key).toBe('withdraw-7');
    expect(call.functionName).toBe('withdraw');
    expect(call.args).toEqual([7n]);
  });

  test('a dialog stays open when its run fails and closes when it succeeds', async () => {
    connectAs(OWNER);
    setPositions(listOf(makePosition()));
    await show();
    fireEvent.click(within(card(7n)).getByRole('button', { name: /^Withdraw/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, withdraw' }));
    await Promise.resolve();
    expect(screen.getByRole('alertdialog').hasAttribute('open')).toBe(true);

    run.mockResolvedValueOnce({
      ok: true,
      hashes: [],
      receipts: [],
      refreshed: Promise.resolve(),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Yes, withdraw' }));
    await vi.waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
  });
});

/**
 * A pool tick that puts LETH near $2,000: LUSD is token 0 at $1, so LETH (token 1) is worth
 * 1 / 1.0001^tick = $1,999.84.
 */
const DEMO_TICK = -76_012;
const LETH_USD = 1 / 1.0001 ** DEMO_TICK;

function setPoolTick(tick: number) {
  mocks.telemetry = { data: { latestTick: tick, nextId: 9n }, isError: false, isFetching: false };
}

describe('USD', () => {
  test('LETH is priced from the pool tick (sanity check of the fixture)', () => {
    expect(LETH_USD).toBeCloseTo(1999.835, 2);
  });

  test('a card shows its worth and its gain in USD next to the token amounts', async () => {
    connectAs(OWNER);
    setPoolTick(DEMO_TICK);
    setPositions(listOf(makePosition({ actualValue: 5n * ONE + ONE / 50n })));
    await show();
    const own = within(card(7n));
    // 5.02 LETH x $1,999.84 = $10,039.17; the 0.02 LETH gain = $40.00.
    expect(own.getByText('$10,039')).toBeTruthy();
    expect(own.getByText('+$40.00')).toBeTruthy();
    expect(own.getByText('+0.02000 LETH')).toBeTruthy();
  });

  test('LETH follows the pool price, not the ETH/USD feed', async () => {
    connectAs(OWNER);
    setPoolTick(DEMO_TICK);
    setPositions(listOf(makePosition({ actualValue: 5n * ONE + ONE / 50n })));
    await show(undefined, 3000);
    const own = within(card(7n));
    expect(own.getByText('$10,039')).toBeTruthy();
    expect(own.queryByText('$15,060')).toBeNull();
  });

  test('no pool price: the token figures stay and no USD is shown', async () => {
    connectAs(OWNER);
    mocks.telemetry = { data: undefined, isError: false, isFetching: true };
    setPositions(listOf(makePosition({ actualValue: 5n * ONE + ONE / 50n })));
    await show();
    const own = within(card(7n));
    expect(own.getByText('+0.02000 LETH')).toBeTruthy();
    expect(own.queryByText(/\$/)).toBeNull();
  });

  test('two or more of your positions get a total, in tokens and USD', async () => {
    connectAs(OWNER);
    setPoolTick(DEMO_TICK);
    setPositions(
      listOf(
        makePosition({ id: 7n, actualValue: 5n * ONE + ONE / 50n }),
        makePosition({ id: 8n, actualValue: 5n * ONE, benchValue: 5n * ONE }),
      ),
    );
    await show();
    const total = screen.getByText('Your 2 positions together').closest('div');
    const text = (total?.textContent ?? '').replace(/\s+/g, ' ');
    expect(text).toContain('10.0200 LETH');
    // 10.02 LETH x $1,999.84 = $20,038.35.
    expect(text).toContain('$20,038');
    expect(text).toContain('+0.20% vs doing nothing');
    expect(text).toContain('+$40.00');
  });

  test('a pinned position of another wallet is not counted in your total', async () => {
    connectAs(OWNER);
    setPositions(
      listOf(
        makePosition({ id: 7n, actualValue: 5n * ONE }),
        makePosition({ id: 8n, owner: STRANGER, actualValue: 5n * ONE }),
      ),
    );
    await show();
    expect(screen.queryByText(/positions together/)).toBeNull();
  });

  test("one position, or somebody else's list: no total", async () => {
    connectAs(OWNER);
    setPositions(listOf(makePosition()));
    await show();
    expect(screen.queryByText(/positions together/)).toBeNull();
  });
});

describe('fee vault', () => {
  test('no wallet: no amount, and the button says what is missing', async () => {
    await show();
    const vault = within(screen.getByRole('region', { name: 'Strategy author fees' }));
    expect(vault.getByText('Claimable LUSD')).toBeTruthy();
    expect(vault.getByText('Claimable LETH')).toBeTruthy();
    const buttons = vault.getAllByRole('button', { name: 'Connect a wallet' });
    expect(buttons).toHaveLength(2);
    expect((buttons[0] as HTMLButtonElement).disabled).toBe(true);
  });

  test('nothing owed: six decimals and "Nothing to claim"', async () => {
    connectAs(STRANGER);
    mocks.fees = { data: { owed0: 0n, owed1: 0n }, isError: false };
    await show();
    const vault = within(screen.getByRole('region', { name: 'Strategy author fees' }));
    expect(vault.getAllByText('0.000000')).toHaveLength(2);
    expect(vault.getAllByRole('button', { name: 'Nothing to claim' })).toHaveLength(2);
  });

  test('something owed: Claim sends claim(currency) for that token only', async () => {
    connectAs(STRANGER);
    mocks.fees = { data: { owed0: 0n, owed1: ONE / 8_000n }, isError: false };
    setPoolTick(DEMO_TICK);
    await show();
    const vault = within(screen.getByRole('region', { name: 'Strategy author fees' }));
    expect(vault.getByText('0.000125')).toBeTruthy();
    // 0.000125 LETH x $1,999.84 (pool price) = $0.25.
    expect(vault.getByText('$0.25')).toBeTruthy();
    expect(vault.getByRole('button', { name: 'Nothing to claim' })).toBeTruthy();
    fireEvent.click(vault.getByRole('button', { name: 'Claim LETH' }));
    const { key, call } = lastCall();
    expect(key).toBe('claim-LETH');
    expect(call.address).toBe(manifest.leashHook);
    expect(call.functionName).toBe('claim');
    expect(call.args).toEqual([manifest.demoPool.currency1]);
  });

  test('a claim on the wrong chain stays enabled: the runner asks the wallet to switch', async () => {
    connectAs(STRANGER, 130);
    mocks.fees = { data: { owed0: ONE, owed1: 0n }, isError: false };
    await show();
    const button = screen.getByRole('button', { name: 'Claim LUSD' }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
  });
});
