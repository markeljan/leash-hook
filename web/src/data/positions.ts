import { type Address, type PublicClient, zeroAddress } from 'viem';
import { leashHookAbi } from '../generated/abis';
import { decodeContractError } from '../lib/format';
import type { GuardrailsConfig } from '../lib/guardrails';

/**
 * Position discovery and per-position reads, moved out of the old positions panel unchanged.
 * No logs are read: ids 1..min(nextId - 1, 50) are asked for directly.
 */

/** How many ids are scanned, counting up from 1. A position above this is found by lookup only. */
export const DIRECT_SCAN_CAP = 50;
/** With nothing owned and nothing pinned, this many live positions are shown read-only. */
export const READ_ONLY_FALLBACK_COUNT = 3;
/** Quick-pick pills are offered for this many live positions. */
export const POSITION_PILL_COUNT = 5;
/** Tie tolerance, in token1 wei, before a position counts as ahead of its benchmark. */
const TIE_TOLERANCE_WEI = 4n;
const BPS_DENOMINATOR = 10_000n;
const MS_PER_DAY = 86_400_000;

/** What `previewPoke` says about the next move. */
export type PokePreview =
  | { status: 'ready'; move: boolean; allowed: boolean; newLower: number; newUpper: number }
  /** No closed block yet (the contract reverted with NoClosedBlock). */
  | { status: 'no_closed_block' }
  /** The preview could not be read; `message` is the decoded reason. */
  | { status: 'error'; message: string };

export interface HydratedPosition {
  id: bigint;
  owner: Address;
  tickLower: number;
  tickUpper: number;
  /** The benchmark ("doing nothing") range the position is measured against. */
  benchLower: number;
  benchUpper: number;
  /** UTC day number (`timestamp / 1 days`) of the last move. */
  lastMoveDay: number;
  /** Moves made on `lastMoveDay`. Stale once the UTC day rolls over: use `movesTodayOf`. */
  movesToday: number;
  strategy: Address;
  liquidity: bigint;
  benchLiquidity: bigint;
  /** Token wei the hook holds for the position outside the range. */
  idle0: bigint;
  idle1: bigint;
  rails: GuardrailsConfig;
  autoRebalance: boolean;
  /** Value now and value of the benchmark, in token1 wei at the average price. Null if the read failed. */
  actualValue: bigint | null;
  benchValue: bigint | null;
  /** The strategy's fee in basis points (0 if the read failed). */
  perfFeeBps: number;
  author: Address;
  preview: PokePreview;
}

/** A live position offered as a quick pick. */
export interface PositionPill {
  id: bigint;
  strategy: Address;
  autoRebalance: boolean;
  /** True when its range differs from its benchmark range. */
  rebalanced: boolean;
}

export interface PositionsData {
  positions: HydratedPosition[];
  seededPills: PositionPill[];
  /** True when the list is the read-only fallback (nothing owned, nothing pinned). */
  showingDemoFallback: boolean;
}

export interface FetchPositionsInput {
  leashHook: Address;
  /** The connected wallet, or undefined when read-only. */
  address: Address | undefined;
  /** Pinned ids, most recently pinned first. */
  pinnedIds: readonly bigint[];
  /** `nextId` from the hook (ids start at 1). */
  nextId: bigint | null;
}

/** The ids the scan asks for: 1 .. min(nextId - 1, 50), ascending. */
export function scanIdsFor(nextId: bigint | null): bigint[] {
  const totalCreated = nextId && nextId > 1n ? Number(nextId - 1n) : 0;
  const scanCap = Math.min(totalCreated, DIRECT_SCAN_CAP);
  const ids: bigint[] = [];
  for (let i = 1; i <= scanCap; i++) ids.push(BigInt(i));
  return ids;
}

/** Plain `#1 .. #min(nextId - 1, 5)` ids to offer while the positions are still loading. */
export function quickPickIdsFor(nextId: bigint | null): bigint[] {
  return scanIdsFor(nextId).slice(0, POSITION_PILL_COUNT);
}

function rawExcess(position: HydratedPosition): bigint {
  const actual = position.actualValue ?? 0n;
  const bench = position.benchValue ?? 0n;
  return actual > bench ? actual - bench : 0n;
}

/**
 * Order of the list: pinned first, in pin order; then, for the read-only fallback, the
 * biggest lead over the benchmark first, then automatic ones, then the lowest id; for the
 * wallet's own positions, the newest id first. Returns a new array.
 */
export function sortPositions(
  positions: readonly HydratedPosition[],
  pinnedIds: readonly bigint[],
  showingDemoFallback: boolean,
): HydratedPosition[] {
  const pinnedOrder = new Map(pinnedIds.map((id, index) => [id, index]));
  return [...positions].sort((a, b) => {
    const aPin = pinnedOrder.get(a.id);
    const bPin = pinnedOrder.get(b.id);
    if (aPin !== undefined && bPin !== undefined) return aPin - bPin;
    if (aPin !== undefined) return -1;
    if (bPin !== undefined) return 1;

    if (showingDemoFallback) {
      const aExcess = rawExcess(a);
      const bExcess = rawExcess(b);
      if (aExcess !== bExcess) return aExcess > bExcess ? -1 : 1;
      if (a.autoRebalance !== b.autoRebalance) return a.autoRebalance ? -1 : 1;
      return a.id < b.id ? -1 : 1;
    }

    return a.id < b.id ? 1 : -1;
  });
}

/** True when `address` owns the position (case-insensitive). False with no wallet. */
export function isPositionOwner(
  position: Pick<HydratedPosition, 'owner'>,
  address: string | undefined,
): boolean {
  return Boolean(address) && position.owner.toLowerCase() === address?.toLowerCase();
}

/** True when the strategy has moved the range away from where the benchmark still sits. */
export function hasRebalanced(
  position: Pick<HydratedPosition, 'tickLower' | 'tickUpper' | 'benchLower' | 'benchUpper'>,
): boolean {
  return position.tickLower !== position.benchLower || position.tickUpper !== position.benchUpper;
}

export interface PositionGain {
  /** Value now, in token1 wei (0 when the read failed). */
  actual: bigint;
  /** Value of doing nothing, in token1 wei (0 when the read failed). */
  bench: bigint;
  /** Lead over the benchmark beyond the 4-wei tie tolerance, else 0. */
  excess: bigint;
  /** Estimated strategy fee: excess x perfFeeBps / 10,000. */
  estAuthorFee: bigint;
}

/** Lead over the benchmark and the fee it would cost, as the old position card computed them. */
export function positionGain(
  position: Pick<HydratedPosition, 'actualValue' | 'benchValue' | 'perfFeeBps'>,
): PositionGain {
  const actual = position.actualValue ?? 0n;
  const bench = position.benchValue ?? 0n;
  const excess = actual > bench + TIE_TOLERANCE_WEI ? actual - bench : 0n;
  const estAuthorFee = excess > 0n ? (excess * BigInt(position.perfFeeBps)) / BPS_DENOMINATOR : 0n;
  return { actual, bench, excess, estAuthorFee };
}

export interface MovesToday {
  /** Moves that count against today's limit. */
  used: number;
  /** The daily limit (`maxMovesPerDay`). */
  limit: number;
  /** Moves made on an earlier UTC day that the contract still reports, else 0. */
  prior: number;
  /** True when the last move happened today (UTC). */
  isSameUtcDay: boolean;
}

/**
 * Moves used today. The contract keeps the counter of the day of the last move and resets it
 * lazily, so on a new UTC day the raw number is yesterday's: this corrects for that.
 * `nowMs` defaults to the viewer's clock.
 */
export function movesTodayOf(
  position: Pick<HydratedPosition, 'lastMoveDay' | 'movesToday' | 'rails'>,
  nowMs: number = Date.now(),
): MovesToday {
  const currentUtcDay = Math.floor(nowMs / MS_PER_DAY);
  const isSameUtcDay = position.lastMoveDay === currentUtcDay;
  return {
    used: isSameUtcDay ? position.movesToday : 0,
    limit: position.rails.maxMovesPerDay,
    prior: isSameUtcDay ? 0 : position.movesToday,
    isSameUtcDay,
  };
}

/** How a preview reads on a card. First match wins, as in the old badge. */
export type PreviewKind =
  /** A move is ready and allowed. */
  | 'move-ready'
  /** The strategy wants to move but the owner's rules block it. */
  | 'blocked'
  /** Waiting for a closed block. */
  | 'waiting'
  /** Nothing to do; the range has been moved before. */
  | 'settled-moved'
  /** Nothing to do; the range never moved. */
  | 'settled';

export function previewKindOf(
  position: Pick<
    HydratedPosition,
    'preview' | 'tickLower' | 'tickUpper' | 'benchLower' | 'benchUpper'
  >,
): PreviewKind {
  const { preview } = position;
  if (preview.status === 'ready' && preview.move && preview.allowed) return 'move-ready';
  if (preview.status === 'ready' && preview.move) return 'blocked';
  if (preview.status === 'no_closed_block') return 'waiting';
  return hasRebalanced(position) ? 'settled-moved' : 'settled';
}

/**
 * Read the positions to show: the wallet's own within the scan, every pinned id, or the first
 * three live ones when there is nothing else. A read that fails drops that id (or leaves a
 * neutral value), exactly as before; it never fails the whole query.
 */
export async function fetchPositions(
  publicClient: PublicClient,
  input: FetchPositionsInput,
): Promise<PositionsData> {
  const { leashHook, address, pinnedIds, nextId } = input;
  const idSet = new Set<bigint>(pinnedIds);
  const scanIds = scanIdsFor(nextId);

  const readPosition = (id: bigint) =>
    publicClient
      .readContract({
        address: leashHook,
        abi: leashHookAbi,
        functionName: 'getPosition',
        args: [id],
      })
      .catch(() => null);

  const readAutoFlag = (id: bigint) =>
    publicClient
      .readContract({
        address: leashHook,
        abi: leashHookAbi,
        functionName: 'isAutoRebalance',
        args: [id],
      })
      .catch(() => false);

  type RawPosition = NonNullable<Awaited<ReturnType<typeof readPosition>>>;
  const rawPositions = new Map<bigint, RawPosition>();
  const activeScannedIds: bigint[] = [];
  let ownedFound = 0;

  if (scanIds.length > 0) {
    const scanned = await Promise.all(
      scanIds.map((id) => readPosition(id).then((position) => ({ id, position }))),
    );
    for (const item of scanned) {
      if (!item.position || item.position.owner.toLowerCase() === zeroAddress) continue;
      rawPositions.set(item.id, item.position);
      activeScannedIds.push(item.id);
      if (isPositionOwner(item.position, address)) {
        ownedFound += 1;
        idSet.add(item.id);
      }
    }
  }

  const pillIds = activeScannedIds.slice(0, POSITION_PILL_COUNT);
  const pillAutoFlags = await Promise.all(pillIds.map((id) => readAutoFlag(id)));
  const autoFlags = new Map<bigint, boolean>();
  const seededPills: PositionPill[] = [];
  pillIds.forEach((id, index) => {
    const position = rawPositions.get(id);
    if (!position) return;
    const autoRebalance = Boolean(pillAutoFlags[index]);
    autoFlags.set(id, autoRebalance);
    seededPills.push({
      id,
      strategy: position.strategy,
      autoRebalance,
      rebalanced:
        Number(position.tickLower) !== Number(position.benchLower) ||
        Number(position.tickUpper) !== Number(position.benchUpper),
    });
  });

  const showingDemoFallback = ownedFound === 0 && idSet.size === 0 && activeScannedIds.length > 0;
  if (showingDemoFallback) {
    for (const id of activeScannedIds.slice(0, READ_ONLY_FALLBACK_COUNT)) idSet.add(id);
  }

  const targetIds = Array.from(idSet);
  if (targetIds.length === 0) {
    return { positions: [], seededPills, showingDemoFallback: false };
  }

  const hydrated = await Promise.all(
    targetIds.map(async (id): Promise<HydratedPosition | null> => {
      const raw = rawPositions.get(id) ?? (await readPosition(id));
      if (!raw || raw.owner.toLowerCase() === zeroAddress) return null;

      const cachedAuto = autoFlags.get(id);
      const [autoFlag, performance, strategyInfo, preview] = await Promise.all([
        cachedAuto !== undefined ? Promise.resolve(cachedAuto) : readAutoFlag(id),
        publicClient
          .readContract({
            address: leashHook,
            abi: leashHookAbi,
            functionName: 'performance',
            args: [id],
          })
          .catch(() => null),
        publicClient
          .readContract({
            address: leashHook,
            abi: leashHookAbi,
            functionName: 'strategies',
            args: [raw.strategy],
          })
          .catch(() => null),
        publicClient
          .readContract({
            address: leashHook,
            abi: leashHookAbi,
            functionName: 'previewPoke',
            args: [id],
          })
          .then(
            ([move, allowed, newLower, newUpper]): PokePreview => ({
              status: 'ready',
              move: Boolean(move),
              allowed: Boolean(allowed),
              newLower: Number(newLower),
              newUpper: Number(newUpper),
            }),
          )
          .catch((err: unknown): PokePreview => {
            const message = decodeContractError(err);
            if (message.includes('NoClosedBlock')) return { status: 'no_closed_block' };
            return { status: 'error', message };
          }),
      ]);

      return {
        id,
        owner: raw.owner,
        tickLower: Number(raw.tickLower),
        tickUpper: Number(raw.tickUpper),
        benchLower: Number(raw.benchLower),
        benchUpper: Number(raw.benchUpper),
        lastMoveDay: Number(raw.lastMoveDay),
        movesToday: Number(raw.movesToday),
        strategy: raw.strategy,
        liquidity: BigInt(raw.liquidity),
        benchLiquidity: BigInt(raw.benchLiquidity),
        idle0: BigInt(raw.idle0),
        idle1: BigInt(raw.idle1),
        rails: {
          minWidth: Number(raw.rails.minWidth),
          maxWidth: Number(raw.rails.maxWidth),
          maxDrift: Number(raw.rails.maxDrift),
          maxMovesPerDay: Number(raw.rails.maxMovesPerDay),
          minDeployedBps: Number(raw.rails.minDeployedBps),
          maxTwapDeviation: Number(raw.rails.maxTwapDeviation),
        },
        autoRebalance: Boolean(autoFlag),
        actualValue: performance ? BigInt(performance[0]) : null,
        benchValue: performance ? BigInt(performance[1]) : null,
        author: strategyInfo ? strategyInfo[0] : zeroAddress,
        perfFeeBps: strategyInfo ? Number(strategyInfo[1]) : 0,
        preview,
      };
    }),
  );

  const valid = hydrated.filter((position): position is HydratedPosition => position !== null);
  return {
    positions: sortPositions(valid, pinnedIds, showingDemoFallback),
    seededPills,
    showingDemoFallback,
  };
}
