import type { Address, PublicClient } from 'viem';
import { backtesterAbi } from '../generated/abis';
import type { DeploymentManifest, StrategyAddresses } from '../generated/deployments';
import { computeValueDelta, type DeltaMetrics, isNonZeroAddress } from '../lib/format';
import type { GuardrailsConfig } from '../lib/guardrails';

/**
 * The on-chain strategy comparison (`Backtester.compare`), moved out of the old leaderboard
 * panel unchanged: the candidates, the window limit, the leader rule and the bar widths.
 */

/** `Backtester.MAX_COMPARISON_STEPS`: candidates x (window - 1) may not exceed this. */
export const MAX_COMPARISON_STEPS = 512;
/** The smallest history window the replay accepts. */
export const MIN_COMPARE_WINDOW = 2;

const BPS_SCALE = 1_000_000n;

export interface CompareRow {
  strategy: Address;
  author: Address;
  /** The strategy's fee, in basis points. */
  perfFeeBps: number;
  /** Settled results across all pools and all time. */
  liveWins: number;
  liveTies: number;
  liveLosses: number;
  replay: {
    /** Value at the end of the replay, in token1 wei, before the strategy fee. */
    strategyValue: bigint;
    /** Value of leaving the range alone, in token1 wei. */
    benchmarkValue: bigint;
    /** Intervals replayed (observations - 1). */
    steps: number;
    /** Moves the strategy made. */
    moves: number;
    /** Moves the rules refused. */
    rejected: number;
    finalLower: number;
    finalUpper: number;
  };
}

/** A row plus what the screens derive from it. */
export interface ScoredCompareRow extends CompareRow {
  /** Difference against doing nothing: `pctText`, `bpsText`, `sign`. */
  delta: DeltaMetrics;
  /** Difference in basis points (0 when the benchmark is 0). */
  diffBps: number;
  /** Highest replay value AND ahead of its own benchmark. At most one row. */
  isLeader: boolean;
  /** Bar width in percent: 6 when flat, else 10 to 100 relative to the largest difference. */
  barWidthPct: number;
}

/** The strategies compared: hold, trailing, volatility, in that order, without unset ones. */
export function candidateAddressesOf(strategies: StrategyAddresses): Address[] {
  return [strategies.hold, strategies.trailing, strategies.volatility].filter((address) =>
    isNonZeroAddress(address),
  );
}

/** The longest history window the contract accepts for this many strategies (171 for three). */
export function maxSafeWindowFor(candidateCount: number): number {
  return Math.min(
    MAX_COMPARISON_STEPS,
    Math.floor(MAX_COMPARISON_STEPS / Math.max(1, candidateCount)) + 1,
  );
}

/** The window actually sent: the chosen one, capped at the longest safe one. */
export function effectiveWindowFor(window: number, candidateCount: number): number {
  return Math.min(window, maxSafeWindowFor(candidateCount));
}

function diffBpsOf(row: CompareRow): number {
  if (row.replay.benchmarkValue <= 0n) return 0;
  const diff = row.replay.strategyValue - row.replay.benchmarkValue;
  return Number((diff * BPS_SCALE) / row.replay.benchmarkValue) / 100;
}

/** The address (lower case) of the first row with the strictly greatest replay value, or null. */
export function bestStrategyOf(rows: readonly CompareRow[]): string | null {
  const first = rows[0];
  if (!first) return null;
  let best = first;
  for (const row of rows) {
    if (row.replay.strategyValue > best.replay.strategyValue) best = row;
  }
  return best.strategy.toLowerCase();
}

/** The largest absolute difference in basis points across the rows, never below 1. */
export function maxAbsDeltaBpsOf(rows: readonly CompareRow[]): number {
  let max = 1;
  for (const row of rows) {
    if (row.replay.benchmarkValue === 0n) continue;
    const bps = Math.abs(diffBpsOf(row));
    if (bps > max) max = bps;
  }
  return max;
}

/** Rows in the order the contract returned them (never sorted), with the derived figures. */
export function scoreCompareRows(rows: readonly CompareRow[]): ScoredCompareRow[] {
  const best = bestStrategyOf(rows);
  const maxAbsDeltaBps = maxAbsDeltaBpsOf(rows);
  return rows.map((row) => {
    const delta = computeValueDelta(row.replay.strategyValue, row.replay.benchmarkValue);
    const diffBps = diffBpsOf(row);
    return {
      ...row,
      delta,
      diffBps,
      isLeader: best === row.strategy.toLowerCase() && delta.sign === 'pos',
      barWidthPct:
        delta.sign === 'flat'
          ? 6
          : Math.max(10, Math.min(100, (Math.abs(diffBps) / maxAbsDeltaBps) * 100)),
    };
  });
}

export interface CompareInput {
  rails: GuardrailsConfig;
  tickLower: number;
  tickUpper: number;
  /** Already capped with `effectiveWindowFor`. */
  window: number;
}

/** One `Backtester.compare` read. Rows come back in the order of `candidates`. */
export async function fetchCompare(
  publicClient: PublicClient,
  manifest: DeploymentManifest,
  candidates: readonly Address[],
  input: CompareInput,
): Promise<CompareRow[]> {
  const result = await publicClient.readContract({
    address: manifest.backtester,
    abi: backtesterAbi,
    functionName: 'compare',
    args: [
      manifest.demoPool.poolId,
      candidates,
      {
        minWidth: input.rails.minWidth,
        maxWidth: input.rails.maxWidth,
        maxDrift: input.rails.maxDrift,
        maxMovesPerDay: input.rails.maxMovesPerDay,
        minDeployedBps: input.rails.minDeployedBps,
        maxTwapDeviation: input.rails.maxTwapDeviation,
      },
      input.tickLower,
      input.tickUpper,
      input.window,
    ],
  });

  return result.map((card) => ({
    strategy: card.strategy,
    author: card.author,
    perfFeeBps: Number(card.perfFeeBps),
    liveWins: Number(card.liveWins),
    liveTies: Number(card.liveTies),
    liveLosses: Number(card.liveLosses),
    replay: {
      strategyValue: BigInt(card.replay.strategyValue),
      benchmarkValue: BigInt(card.replay.benchmarkValue),
      steps: Number(card.replay.steps),
      moves: Number(card.replay.moves),
      rejected: Number(card.replay.rejected),
      finalLower: Number(card.replay.finalLower),
      finalUpper: Number(card.replay.finalUpper),
    },
  }));
}
