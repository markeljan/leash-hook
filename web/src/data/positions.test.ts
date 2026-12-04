import { type Address, type PublicClient, zeroAddress } from 'viem';
import { describe, expect, test, vi } from 'vitest';
import { formatTokenAmount } from '../lib/format';
import { DEFAULT_GUARDRAILS } from '../lib/guardrails';
import {
  DIRECT_SCAN_CAP,
  fetchPositions,
  type HydratedPosition,
  hasRebalanced,
  isPositionOwner,
  movesTodayOf,
  POSITION_PILL_COUNT,
  positionGain,
  previewKindOf,
  quickPickIdsFor,
  READ_ONLY_FALLBACK_COUNT,
  scanIdsFor,
  sortPositions,
} from './positions';

const HOOK: Address = '0xEA3ef1025c43d025d7A151F09a17d563fb025040';
const ALICE: Address = '0x00000000000000000000000000000000000000A1';
const BOB: Address = '0x00000000000000000000000000000000000000b2';
const TRAILING: Address = '0x00000000000000000000000000000000000000c3';
const AUTHOR: Address = '0x00000000000000000000000000000000000000d4';
const E18 = 10n ** 18n;

// ---- a hand-made chain -------------------------------------------------------------------------

interface FakePosition {
  owner: Address;
  tickLower?: number;
  tickUpper?: number;
  benchLower?: number;
  benchUpper?: number;
  auto?: boolean;
  /** [actualValue, benchValue], or 'fail' for a read that throws. */
  performance?: readonly [bigint, bigint] | 'fail';
  /** [move, allowed, newLower, newUpper], or an error to throw. */
  preview?: readonly [boolean, boolean, number, number] | Error;
  /** `getPosition` throws. */
  unreadable?: boolean;
}

function rawOf(position: FakePosition) {
  return {
    owner: position.owner,
    tickLower: position.tickLower ?? -120,
    tickUpper: position.tickUpper ?? 120,
    lastMoveDay: 20_000,
    movesToday: 1,
    strategy: TRAILING,
    liquidity: 1_000n,
    benchLiquidity: 900n,
    benchLower: position.benchLower ?? -120,
    benchUpper: position.benchUpper ?? 120,
    poolId: `0x${'00'.repeat(32)}`,
    rails: { ...DEFAULT_GUARDRAILS },
    idle0: 5n,
    idle1: 7n,
    benchIdle0: 0n,
    benchIdle1: 0n,
    benchFeeGrowthInside0X128: 0n,
    benchFeeGrowthInside1X128: 0n,
  };
}

function fakeChain(
  positions: Record<number, FakePosition>,
  options: { strategiesFail?: boolean } = {},
) {
  const calls: string[] = [];
  const readContract = vi.fn(
    async (request: { address: Address; functionName: string; args?: readonly unknown[] }) => {
      const arg = request.args?.[0];
      calls.push(`${request.functionName}(${String(arg)})`);
      expect(request.address).toBe(HOOK);
      if (request.functionName === 'strategies') {
        if (options.strategiesFail) throw new Error('rate limited');
        expect(arg).toBe(TRAILING);
        return [AUTHOR, 1000, 3n, 1n, 2n];
      }
      const position = positions[Number(arg)];
      switch (request.functionName) {
        case 'getPosition':
          if (position?.unreadable) throw new Error('rate limited');
          // An id that was never created, or was withdrawn, reads as all zeros.
          return rawOf(position ?? { owner: zeroAddress });
        case 'isAutoRebalance':
          return position?.auto ?? false;
        case 'performance': {
          const performance = position?.performance ?? [20n * E18, 20n * E18];
          if (performance === 'fail') throw new Error('rate limited');
          return performance;
        }
        case 'previewPoke': {
          const preview = position?.preview ?? [false, false, 0, 0];
          if (preview instanceof Error) throw preview;
          return preview;
        }
        default:
          throw new Error(`unexpected read ${request.functionName}`);
      }
    },
  );
  const count = (prefix: string) => calls.filter((call) => call.startsWith(prefix)).length;
  return { publicClient: { readContract } as unknown as PublicClient, calls, count };
}

const ids = (positions: readonly { id: bigint }[]) => positions.map((position) => position.id);

// ---- discovery ---------------------------------------------------------------------------------

describe('which ids are scanned', () => {
  test('1 to nextId - 1, capped at 50', () => {
    expect(DIRECT_SCAN_CAP).toBe(50);
    expect(scanIdsFor(null)).toEqual([]);
    expect(scanIdsFor(0n)).toEqual([]);
    expect(scanIdsFor(1n)).toEqual([]);
    expect(scanIdsFor(2n)).toEqual([1n]);
    expect(scanIdsFor(4n)).toEqual([1n, 2n, 3n]);
    expect(scanIdsFor(51n)).toHaveLength(50);
    const capped = scanIdsFor(500n);
    expect(capped).toHaveLength(50);
    expect(capped[0]).toBe(1n);
    expect(capped[49]).toBe(50n);
  });

  test('the plain quick picks are the first five of them', () => {
    expect(POSITION_PILL_COUNT).toBe(5);
    expect(quickPickIdsFor(null)).toEqual([]);
    expect(quickPickIdsFor(4n)).toEqual([1n, 2n, 3n]);
    expect(quickPickIdsFor(80n)).toEqual([1n, 2n, 3n, 4n, 5n]);
  });

  test('nothing is read before any position exists', async () => {
    const chain = fakeChain({});
    for (const nextId of [null, 1n]) {
      const data = await fetchPositions(chain.publicClient, {
        leashHook: HOOK,
        address: undefined,
        pinnedIds: [],
        nextId,
      });
      expect(data).toEqual({ positions: [], seededPills: [], showingDemoFallback: false });
    }
    expect(chain.calls).toEqual([]);
  });

  test('a position above id 50 is never scanned', async () => {
    const chain = fakeChain({ 60: { owner: ALICE } });
    const data = await fetchPositions(chain.publicClient, {
      leashHook: HOOK,
      address: ALICE,
      pinnedIds: [],
      nextId: 80n,
    });
    expect(chain.count('getPosition')).toBe(50);
    expect(chain.calls).toContain('getPosition(50)');
    expect(chain.calls).not.toContain('getPosition(51)');
    // Alice owns #60, but it is out of reach of the scan (known limit, reachable by lookup).
    expect(data.positions).toEqual([]);
  });
});

describe('the read-only fallback', () => {
  const live: Record<number, FakePosition> = {
    1: { owner: BOB },
    2: { owner: zeroAddress }, // withdrawn
    3: { owner: BOB, auto: true },
    4: { owner: BOB, unreadable: true }, // the read failed: dropped silently
    5: { owner: BOB },
    6: { owner: BOB },
    7: { owner: BOB },
    8: { owner: BOB },
  };

  test('with no wallet and no pins: the first three live positions, by id', async () => {
    expect(READ_ONLY_FALLBACK_COUNT).toBe(3);
    const chain = fakeChain(live);
    const data = await fetchPositions(chain.publicClient, {
      leashHook: HOOK,
      address: undefined,
      pinnedIds: [],
      nextId: 9n,
    });

    expect(data.showingDemoFallback).toBe(true);
    // Chosen: #1, #3, #5 (the first three alive). Order: equal lead, so automatic first, then id.
    expect(ids(data.positions)).toEqual([3n, 1n, 5n]);
    // Pills: the first five alive, whatever is shown.
    expect(data.seededPills).toEqual([
      { id: 1n, strategy: TRAILING, autoRebalance: false, rebalanced: false },
      { id: 3n, strategy: TRAILING, autoRebalance: true, rebalanced: false },
      { id: 5n, strategy: TRAILING, autoRebalance: false, rebalanced: false },
      { id: 6n, strategy: TRAILING, autoRebalance: false, rebalanced: false },
      { id: 7n, strategy: TRAILING, autoRebalance: false, rebalanced: false },
    ]);
  });

  test('the same for a wallet that owns nothing', async () => {
    const chain = fakeChain(live);
    const data = await fetchPositions(chain.publicClient, {
      leashHook: HOOK,
      address: ALICE,
      pinnedIds: [],
      nextId: 9n,
    });
    expect(data.showingDemoFallback).toBe(true);
    expect(data.positions).toHaveLength(3);
  });

  test('no fallback as soon as something is pinned, even an id that does not exist', async () => {
    const chain = fakeChain(live);
    const data = await fetchPositions(chain.publicClient, {
      leashHook: HOOK,
      address: undefined,
      pinnedIds: [99n],
      nextId: 9n,
    });
    expect(data.showingDemoFallback).toBe(false);
    // #99 does not exist: it is dropped without a message.
    expect(data.positions).toEqual([]);
    expect(data.seededPills).toHaveLength(5);
  });

  test('no live position at all: empty, and not called a fallback', async () => {
    const chain = fakeChain({ 1: { owner: zeroAddress } });
    const data = await fetchPositions(chain.publicClient, {
      leashHook: HOOK,
      address: undefined,
      pinnedIds: [],
      nextId: 3n,
    });
    expect(data).toEqual({ positions: [], seededPills: [], showingDemoFallback: false });
  });

  test('each read happens once: the pill flags are reused', async () => {
    const chain = fakeChain(live);
    await fetchPositions(chain.publicClient, {
      leashHook: HOOK,
      address: undefined,
      pinnedIds: [],
      nextId: 9n,
    });
    expect(chain.count('getPosition')).toBe(8);
    expect(chain.count('isAutoRebalance')).toBe(5);
    expect(chain.count('performance')).toBe(3);
    expect(chain.count('strategies')).toBe(3);
    expect(chain.count('previewPoke')).toBe(3);
  });
});

describe("a wallet's own positions and pins", () => {
  const mixed: Record<number, FakePosition> = {
    1: { owner: BOB },
    2: { owner: ALICE },
    3: { owner: BOB },
    4: { owner: ALICE.toUpperCase().replace('0X', '0x') as Address },
    60: { owner: BOB },
  };

  test('own positions only, newest first; the owner check ignores letter case', async () => {
    const chain = fakeChain(mixed);
    const data = await fetchPositions(chain.publicClient, {
      leashHook: HOOK,
      address: ALICE.toLowerCase() as Address,
      pinnedIds: [],
      nextId: 5n,
    });
    expect(data.showingDemoFallback).toBe(false);
    expect(ids(data.positions)).toEqual([4n, 2n]);
  });

  test('pins come first, in pin order, whoever owns them; then own positions', async () => {
    const chain = fakeChain(mixed);
    const data = await fetchPositions(chain.publicClient, {
      leashHook: HOOK,
      address: ALICE,
      pinnedIds: [3n, 60n, 2n],
      nextId: 80n,
    });
    expect(ids(data.positions)).toEqual([3n, 60n, 2n, 4n]);
    // #60 is beyond the scan: one extra read fetches it.
    expect(chain.count('getPosition')).toBe(51);
    expect(chain.calls).toContain('getPosition(60)');
    // #60 is not among the first five live ids, so its automatic flag is read on its own.
    expect(chain.calls).toContain('isAutoRebalance(60)');
  });
});

describe('what a position carries', () => {
  test('every field, converted', async () => {
    const chain = fakeChain({
      1: {
        owner: ALICE,
        tickLower: 60,
        tickUpper: 300,
        auto: true,
        performance: [2005n * 10n ** 16n, 20n * E18],
        preview: [true, true, 120, 360],
      },
    });
    const data = await fetchPositions(chain.publicClient, {
      leashHook: HOOK,
      address: ALICE,
      pinnedIds: [],
      nextId: 2n,
    });
    expect(data.positions).toEqual([
      {
        id: 1n,
        owner: ALICE,
        tickLower: 60,
        tickUpper: 300,
        benchLower: -120,
        benchUpper: 120,
        lastMoveDay: 20_000,
        movesToday: 1,
        strategy: TRAILING,
        liquidity: 1_000n,
        benchLiquidity: 900n,
        idle0: 5n,
        idle1: 7n,
        rails: DEFAULT_GUARDRAILS,
        autoRebalance: true,
        actualValue: 2005n * 10n ** 16n,
        benchValue: 20n * E18,
        perfFeeBps: 1000,
        author: AUTHOR,
        preview: { status: 'ready', move: true, allowed: true, newLower: 120, newUpper: 360 },
      },
    ]);
    expect(data.seededPills[0]?.rebalanced).toBe(true);
  });

  test('a failed side read leaves a neutral value and never fails the list', async () => {
    const chain = fakeChain(
      {
        1: {
          owner: ALICE,
          performance: 'fail',
          preview: new Error('execution reverted: NoClosedBlock()'),
        },
        2: { owner: ALICE, preview: new Error('execution reverted: RateLimited()') },
      },
      { strategiesFail: true },
    );
    const data = await fetchPositions(chain.publicClient, {
      leashHook: HOOK,
      address: ALICE,
      pinnedIds: [],
      nextId: 3n,
    });
    const [second, first] = data.positions;
    expect(first).toMatchObject({
      id: 1n,
      actualValue: null,
      benchValue: null,
      perfFeeBps: 0,
      author: zeroAddress,
      preview: { status: 'no_closed_block' },
    });
    expect(second).toMatchObject({
      id: 2n,
      preview: {
        status: 'error',
        message:
          'RateLimited: Daily rebalance move cap (maxMovesPerDay) reached for this position.',
      },
    });
  });
});

// ---- pure rules --------------------------------------------------------------------------------

function position(patch: Partial<HydratedPosition> & { id: bigint }): HydratedPosition {
  return {
    owner: BOB,
    tickLower: -120,
    tickUpper: 120,
    benchLower: -120,
    benchUpper: 120,
    lastMoveDay: 0,
    movesToday: 0,
    strategy: TRAILING,
    liquidity: 0n,
    benchLiquidity: 0n,
    idle0: 0n,
    idle1: 0n,
    rails: DEFAULT_GUARDRAILS,
    autoRebalance: false,
    actualValue: 20n * E18,
    benchValue: 20n * E18,
    perfFeeBps: 1000,
    author: AUTHOR,
    preview: { status: 'ready', move: false, allowed: false, newLower: 0, newUpper: 0 },
    ...patch,
  };
}

describe('sort order', () => {
  test('own positions: newest id first', () => {
    const list = [position({ id: 2n }), position({ id: 9n }), position({ id: 4n })];
    expect(ids(sortPositions(list, [], false))).toEqual([9n, 4n, 2n]);
    // A new array: the input is left alone.
    expect(ids(list)).toEqual([2n, 9n, 4n]);
  });

  test('pinned first, most recently pinned first', () => {
    const list = [position({ id: 2n }), position({ id: 9n }), position({ id: 4n })];
    expect(ids(sortPositions(list, [4n, 2n], false))).toEqual([4n, 2n, 9n]);
    expect(ids(sortPositions(list, [2n, 4n], true))).toEqual([2n, 4n, 9n]);
  });

  test('fallback: biggest lead, then automatic, then lowest id', () => {
    const list = [
      position({ id: 1n }),
      position({ id: 2n, autoRebalance: true }),
      position({ id: 3n, actualValue: 21n * E18 }),
      position({ id: 4n, actualValue: 20n * E18 + 1n }),
      position({ id: 5n, actualValue: 19n * E18, autoRebalance: true }),
      position({ id: 6n, actualValue: null, benchValue: null }),
    ];
    // #4 leads by one wei: the order has no 4-wei tolerance. A loss counts as no lead.
    expect(ids(sortPositions(list, [], true))).toEqual([3n, 4n, 2n, 5n, 1n, 6n]);
  });
});

describe('small rules', () => {
  test('owner: case-insensitive, never without a wallet', () => {
    expect(isPositionOwner({ owner: ALICE }, ALICE.toLowerCase())).toBe(true);
    expect(isPositionOwner({ owner: ALICE }, BOB)).toBe(false);
    expect(isPositionOwner({ owner: ALICE }, undefined)).toBe(false);
    expect(isPositionOwner({ owner: zeroAddress }, '')).toBe(false);
  });

  test('rebalanced: the range left the benchmark range', () => {
    expect(hasRebalanced(position({ id: 1n }))).toBe(false);
    expect(hasRebalanced(position({ id: 1n, tickLower: -60 }))).toBe(true);
    expect(hasRebalanced(position({ id: 1n, tickUpper: 180 }))).toBe(true);
  });

  test('lead and estimated fee: the golden vectors', () => {
    const bench = 20n * E18;
    const gain = (actual: bigint, perfFeeBps = 1000) =>
      positionGain({ actualValue: actual, benchValue: bench, perfFeeBps });
    const shown = (value: bigint) => formatTokenAmount(value, 18, 5);

    expect(gain(bench + 4n)).toEqual({ actual: bench + 4n, bench, excess: 0n, estAuthorFee: 0n });
    expect(gain(bench + 5n).excess).toBe(5n);
    expect(shown(gain(bench + 5n).excess)).toBe('<0.00001');
    expect(shown(gain(bench + 5n).estAuthorFee)).toBe('0');

    const lead = gain(2005n * 10n ** 16n);
    expect(lead.excess).toBe(5n * 10n ** 16n);
    expect(lead.estAuthorFee).toBe(5n * 10n ** 15n);
    expect(shown(lead.excess)).toBe('0.05');
    expect(shown(lead.estAuthorFee)).toBe('0.005');

    expect(gain(19n * E18).excess).toBe(0n);
    expect(gain(2005n * 10n ** 16n, 0)).toMatchObject({
      excess: 5n * 10n ** 16n,
      estAuthorFee: 0n,
    });
    expect(positionGain({ actualValue: null, benchValue: null, perfFeeBps: 1000 })).toEqual({
      actual: 0n,
      bench: 0n,
      excess: 0n,
      estAuthorFee: 0n,
    });
  });

  test('moves today: the stored counter is only today’s on the day of the last move', () => {
    const day = 20_000;
    const noon = day * 86_400_000 + 12 * 3_600_000;
    const moved = position({ id: 1n, lastMoveDay: day, movesToday: 3 });
    expect(movesTodayOf(moved, noon)).toEqual({ used: 3, limit: 4, prior: 0, isSameUtcDay: true });
    // The last millisecond of that UTC day still counts; the next one does not.
    expect(movesTodayOf(moved, (day + 1) * 86_400_000 - 1).used).toBe(3);
    expect(movesTodayOf(moved, (day + 1) * 86_400_000)).toEqual({
      used: 0,
      limit: 4,
      prior: 3,
      isSameUtcDay: false,
    });
    expect(movesTodayOf(position({ id: 1n, lastMoveDay: 0, movesToday: 0 }), noon)).toEqual({
      used: 0,
      limit: 4,
      prior: 0,
      isSameUtcDay: false,
    });
  });

  test('what the preview means on a card, first match wins', () => {
    const ready = (move: boolean, allowed: boolean) =>
      ({ status: 'ready', move, allowed, newLower: 0, newUpper: 240 }) as const;
    expect(previewKindOf(position({ id: 1n, preview: ready(true, true) }))).toBe('move-ready');
    expect(previewKindOf(position({ id: 1n, preview: ready(true, false) }))).toBe('blocked');
    expect(previewKindOf(position({ id: 1n, preview: { status: 'no_closed_block' } }))).toBe(
      'waiting',
    );
    expect(previewKindOf(position({ id: 1n, preview: ready(false, true) }))).toBe('settled');
    expect(previewKindOf(position({ id: 1n, preview: ready(false, false), tickLower: 0 }))).toBe(
      'settled-moved',
    );
    // A preview that could not be read looks like "nothing to do", as before.
    expect(previewKindOf(position({ id: 1n, preview: { status: 'error', message: 'x' } }))).toBe(
      'settled',
    );
  });
});
