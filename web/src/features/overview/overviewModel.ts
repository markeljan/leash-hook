/**
 * What the Overview screen says, as plain functions: the pool figures, the positions summary
 * rows and the contract list. No React; every address comes from the manifest passed in.
 */
import type { Address } from 'viem';
import {
  HISTORY_CAPACITY,
  type HydratedPosition,
  isPositionOwner,
  type PoolTelemetryData,
} from '../../data';
import type { DeploymentManifest } from '../../generated/deployments';
import { displayTick, displayTickPrice, typographicMinus } from '../../lib/display';
import {
  computeValueDelta,
  explorerAddressUrl,
  isNonZeroAddress,
  shortAddress,
} from '../../lib/format';
import { getStrategyMetaByAddress, type StrategyMeta } from '../../lib/strategies';

// Module scope: a BigInt literal inside a component switches React Compiler off for it.
const ONE = 1n;

/** Rows the positions summary shows before it points at My positions for the rest. */
export const POSITION_SUMMARY_LIMIT = 5;

const NO_VALUE = '—';

/** "0.30% fee" from the pool fee in hundredths of a basis point (3000). */
export function poolFeeLabel(fee: number): string {
  return `${(fee / 10_000).toFixed(2)}% fee`;
}

/** The explorer's name as the old header strip wrote it. */
export function explorerLabel(chainId: number): string {
  return `Uniscan (${chainId === 130 ? 'Mainnet' : 'Sepolia'})`;
}

/** Positions ever opened on the hook: ids run 1 to `nextId - 1`. `null` while unknown. */
export function positionsOpened(nextId: bigint | null | undefined): number | null {
  if (nextId === null || nextId === undefined) return null;
  return nextId > ONE ? Number(nextId - ONE) : 0;
}

/** "3 opened so far": every position ever opened on the hook, withdrawn ones included. */
export function positionsOpenedSentence(count: number): string {
  if (count === 0) return 'None opened yet';
  return `${count} opened so far`;
}

export interface PoolStat {
  key: 'price' | 'twap' | 'history' | 'auto';
  label: string;
  value: string;
  /** Muted text after the value ("/ 512"). */
  unit?: string;
  sub: string;
  tone?: 'cobalt';
}

/** The four tiles of the pool card, from one telemetry read. */
export function poolStats(
  telemetry: Pick<
    PoolTelemetryData,
    'latestTick' | 'twapTick' | 'hasTwap' | 'observationCount' | 'autoQueueLength'
  >,
  symbols: { token0Symbol: string; token1Symbol: string },
): PoolStat[] {
  const { latestTick, twapTick, hasTwap, observationCount, autoQueueLength } = telemetry;
  const quote = `${symbols.token1Symbol} per ${symbols.token0Symbol}`;
  return [
    {
      key: 'price',
      label: 'Current price',
      value: latestTick === null ? NO_VALUE : displayTickPrice(latestTick),
      sub:
        latestTick === null
          ? `${quote} · no price yet`
          : `${quote} · tick ${displayTick(latestTick)}`,
    },
    {
      key: 'twap',
      label: 'Average price (TWAP)',
      value: twapTick === null ? NO_VALUE : displayTickPrice(twapTick),
      // Before the first closed block the contract answers with a stand-in tick: say so.
      sub:
        twapTick === null
          ? 'no price yet'
          : `tick ${displayTick(twapTick)} · ${hasTwap ? 'active' : 'warming up'}`,
      tone: 'cobalt',
    },
    {
      key: 'history',
      label: 'History recorded',
      value: String(observationCount),
      unit: `/ ${HISTORY_CAPACITY}`,
      sub: observationCount === 1 ? 'closed-block price' : 'closed-block prices',
    },
    {
      key: 'auto',
      label: 'On autopilot',
      value: String(autoQueueLength),
      sub: `${autoQueueLength === 1 ? 'position' : 'positions'} in the auto queue`,
    },
  ];
}

export type DeltaSign = 'pos' | 'neg' | 'flat' | 'unknown';

export interface PositionSummaryRow {
  id: bigint;
  /** "#12 · TrailingRange" */
  title: string;
  /** "Yours · on autopilot", or the owner's short address for someone else's. */
  sub: string;
  /** "+0.46%", "−0.20%", "0.00%"; "—" when the value could not be read. */
  delta: string;
  sign: DeltaSign;
  isYours: boolean;
  /** What the position is worth now, in token1 wei; null when it could not be read. */
  value: bigint | null;
}

/** One line of the positions summary. */
export function positionSummaryRow(
  position: HydratedPosition,
  walletAddress: Address | null | undefined,
  strategyLookup: Map<string, StrategyMeta>,
): PositionSummaryRow {
  const isYours = isPositionOwner(position, walletAddress ?? undefined);
  const strategy = getStrategyMetaByAddress(position.strategy, strategyLookup);
  const mode = position.autoRebalance ? 'on autopilot' : 'manual';

  let delta = NO_VALUE;
  let sign: DeltaSign = 'unknown';
  if (position.actualValue !== null && position.benchValue !== null) {
    const metrics = computeValueDelta(position.actualValue, position.benchValue);
    delta = typographicMinus(metrics.pctText);
    sign = metrics.sign;
  }

  return {
    id: position.id,
    title: `#${position.id} · ${strategy.shortName}`,
    sub: `${isYours ? 'Yours' : shortAddress(position.owner)} · ${mode}`,
    delta,
    sign,
    isYours,
    value: position.actualValue,
  };
}

export interface PositionSummary {
  rows: PositionSummaryRow[];
  /** Positions in the list that are not shown here. */
  hidden: number;
}

/** The first rows of the list, in the order the data layer sorted them (yours first). */
export function positionSummary(
  positions: readonly HydratedPosition[],
  walletAddress: Address | null | undefined,
  strategyLookup: Map<string, StrategyMeta>,
  limit: number = POSITION_SUMMARY_LIMIT,
): PositionSummary {
  const shown = positions.slice(0, Math.max(0, limit));
  return {
    rows: shown.map((position) => positionSummaryRow(position, walletAddress, strategyLookup)),
    hidden: positions.length - shown.length,
  };
}

export interface ContractRow {
  key: string;
  label: string;
  address: Address;
  /** False for the zero address: shown as "Not deployed". */
  deployed: boolean;
  /** Explorer page; `null` on a network without an explorer or for the zero address. */
  href: string | null;
}

/** The seven contracts, in the old footer's order, with the artboard's names. */
export function contractRows(manifest: DeploymentManifest): ContractRow[] {
  const entries: [string, string, Address][] = [
    ['leashHook', 'LeashHook', manifest.leashHook],
    ['backtester', 'Backtester', manifest.backtester],
    ['poolManager', 'PoolManager', manifest.poolManager],
    ['hold', 'Hold strategy', manifest.strategies.hold],
    ['trailing', 'TrailingRange strategy', manifest.strategies.trailing],
    ['volatility', 'VolatilityWidth strategy', manifest.strategies.volatility],
    ['swapRouter', 'Demo swap router', manifest.swapRouter],
  ];
  return entries.map(([key, label, address]) => {
    const deployed = isNonZeroAddress(address);
    return {
      key,
      label,
      address,
      deployed,
      href: deployed ? explorerAddressUrl(manifest.explorerUrl, address) : null,
    };
  });
}

/** True when at least one contract has an explorer page (the old strip's rule). */
export function hasExplorerLinks(rows: readonly ContractRow[]): boolean {
  return rows.some((row) => row.href !== null);
}
