import type { Address } from 'viem';
import type { StrategyAddresses } from '../generated/deployments';

export type StrategyKey = 'hold' | 'trailing' | 'volatility';

export interface StrategyMeta {
  key: StrategyKey;
  name: string;
  shortName: string;
  badge: string;
  tagline: string;
  description: string;
  accentClass: string;
  dotColor: string;
}

export const STRATEGY_META: Record<StrategyKey, StrategyMeta> = {
  hold: {
    key: 'hold',
    name: 'HoldStrategy',
    shortName: 'Hold',
    badge: 'PASSIVE CONTROL',
    tagline: 'Never rebalances — pure passive benchmark',
    description:
      'Leaves liquidity untouched in the starting tick band. Serves as the on-chain control group for backtests and live benchmarking.',
    accentClass: 'text-slate-300 border-slate-600/60 bg-slate-800/50',
    dotColor: '#94a3b8',
  },
  trailing: {
    key: 'trailing',
    name: 'TrailingRangeStrategy',
    shortName: 'TrailingRange',
    badge: 'ZERO-SWAP TRAIL',
    tagline: 'Slides range edge adjacent to price on exit',
    description:
      'When price exits the range, shifts the same-width band right up against spot on the side single-sided inventory can fund without swapping.',
    accentClass: 'text-emerald-300 border-emerald-500/40 bg-emerald-500/10',
    dotColor: '#34d399',
  },
  volatility: {
    key: 'volatility',
    name: 'VolatilityWidthStrategy',
    shortName: 'VolatilityWidth',
    badge: 'VOL-ADAPTIVE',
    tagline: 'Sizes width to realized tick volatility',
    description:
      'Reads recent closed-block ticks to tighten range width in calm regimes for denser fees and widen during choppy regimes to cut whipsaw.',
    accentClass: 'text-cyan-300 border-cyan-500/40 bg-cyan-500/10',
    dotColor: '#22d3ee',
  },
};

export const STRATEGY_ORDER: readonly StrategyKey[] = [
  'hold',
  'trailing',
  'volatility',
];

export function buildStrategyLookup(
  addresses: StrategyAddresses,
): Map<string, StrategyMeta> {
  const map = new Map<string, StrategyMeta>();
  map.set(addresses.hold.toLowerCase(), STRATEGY_META.hold);
  map.set(addresses.trailing.toLowerCase(), STRATEGY_META.trailing);
  map.set(addresses.volatility.toLowerCase(), STRATEGY_META.volatility);
  return map;
}

export function getStrategyMetaByAddress(
  address: Address,
  lookup: Map<string, StrategyMeta>,
): StrategyMeta {
  return (
    lookup.get(address.toLowerCase()) ?? {
      key: 'hold',
      name: `Custom (${address.slice(0, 6)}…${address.slice(-4)})`,
      shortName: 'Custom',
      badge: 'CUSTOM',
      tagline: 'External registered IStrategy contract',
      description: 'Custom strategy contract registered on LeashHook.',
      accentClass: 'text-amber-300 border-amber-500/40 bg-amber-500/10',
      dotColor: '#fbbf24',
    }
  );
}
