import type { Address } from 'viem';
import type { StrategyAddresses } from '../generated/deployments';

export type StrategyKey = 'hold' | 'trailing' | 'volatility';

export interface StrategyMeta {
  key: StrategyKey;
  name: string;
  shortName: string;
  badge: string;
  tagline: string;
}

export const STRATEGY_META: Record<StrategyKey, StrategyMeta> = {
  hold: {
    key: 'hold',
    name: 'HoldStrategy',
    shortName: 'Hold',
    badge: 'Passive Control',
    tagline: 'Never rebalances — pure passive benchmark',
  },
  trailing: {
    key: 'trailing',
    name: 'TrailingRangeStrategy',
    shortName: 'TrailingRange',
    badge: 'Zero-Swap Trail',
    tagline: 'Slides range edge adjacent to price on exit',
  },
  volatility: {
    key: 'volatility',
    name: 'VolatilityWidthStrategy',
    shortName: 'VolatilityWidth',
    badge: 'Vol-Adaptive',
    tagline: 'Sizes width to realized tick volatility',
  },
};

export const STRATEGY_ORDER: readonly StrategyKey[] = ['hold', 'trailing', 'volatility'];

/*
 * The redesign's words for each strategy. One source: Open a position, the Switch strategy dialog
 * and Compare all read them from here. The card title next to them is `shortName`.
 */

/** One line on a choice card (Open a position, Switch strategy). */
export const STRATEGY_ONE_LINERS: Record<StrategyKey, string> = {
  hold: 'Never moves. The passive control group.',
  trailing: 'Follows the price when it leaves your range.',
  volatility: 'Tighter in calm markets, wider in choppy ones.',
};

/** The longer description on Compare's strategy cards. */
export const STRATEGY_DESCRIPTIONS: Record<StrategyKey, string> = {
  hold: 'Leaves your range exactly where you put it. Every other strategy is measured against this.',
  trailing:
    'When price leaves your range, it slides the same-width range up against the price, on the side your tokens can fund without a swap.',
  volatility:
    'Reads recent prices to tighten the range in calm markets for denser fees, and widens it when things get choppy.',
};

export interface StrategyTag {
  text: string;
  /** The control group is neutral; a strategy that acts on data is `info` (cobalt). */
  tone: 'info' | 'neutral';
}

/** Compare's tag on a strategy card that is not the leader. */
export const STRATEGY_TAGS: Record<StrategyKey, StrategyTag> = {
  hold: { text: 'The control group', tone: 'neutral' },
  trailing: { text: 'Follows the price', tone: 'info' },
  volatility: { text: 'Adapts to volatility', tone: 'info' },
};

export function buildStrategyLookup(addresses: StrategyAddresses): Map<string, StrategyMeta> {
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
      badge: 'Custom',
      tagline: 'External registered IStrategy contract',
    }
  );
}
