import { describe, expect, test } from 'vitest';
import {
  buildStrategyLookup,
  getStrategyMetaByAddress,
  STRATEGY_DESCRIPTIONS,
  STRATEGY_META,
  STRATEGY_ONE_LINERS,
  STRATEGY_ORDER,
  STRATEGY_TAGS,
} from './strategies';

const HOLD = '0x1111111111111111111111111111111111111111';
const TRAILING = '0x2222222222222222222222222222222222222222';
const VOLATILITY = '0xfeedfacefeedfacefeedfacefeedfacefeedface';

describe('the redesign copy, one source for every screen', () => {
  test('one-liners (Open a position, Switch strategy)', () => {
    expect(STRATEGY_ONE_LINERS).toEqual({
      hold: 'Never moves. The passive control group.',
      trailing: 'Follows the price when it leaves your range.',
      volatility: 'Tighter in calm markets, wider in choppy ones.',
    });
  });

  test('descriptions (Compare cards)', () => {
    expect(STRATEGY_DESCRIPTIONS).toEqual({
      hold: 'Leaves your range exactly where you put it. Every other strategy is measured against this.',
      trailing:
        'When price leaves your range, it slides the same-width range up against the price, on the side your tokens can fund without a swap.',
      volatility:
        'Reads recent prices to tighten the range in calm markets for denser fees, and widens it when things get choppy.',
    });
  });

  test('tags (Compare cards): the control group is neutral, the others are data', () => {
    expect(STRATEGY_TAGS).toEqual({
      hold: { text: 'The control group', tone: 'neutral' },
      trailing: { text: 'Follows the price', tone: 'info' },
      volatility: { text: 'Adapts to volatility', tone: 'info' },
    });
  });

  test('every strategy in the order has every piece of copy', () => {
    expect(STRATEGY_ORDER).toEqual(['hold', 'trailing', 'volatility']);
    for (const key of STRATEGY_ORDER) {
      expect(STRATEGY_META[key].key, key).toBe(key);
      expect(STRATEGY_ONE_LINERS[key].length, key).toBeGreaterThan(0);
      expect(STRATEGY_DESCRIPTIONS[key].length, key).toBeGreaterThan(0);
      expect(STRATEGY_TAGS[key].text.length, key).toBeGreaterThan(0);
    }
  });
});

describe('strategy by address', () => {
  const lookup = buildStrategyLookup({ hold: HOLD, trailing: TRAILING, volatility: VOLATILITY });

  test('the three known addresses, whatever their case', () => {
    expect(getStrategyMetaByAddress(HOLD, lookup).shortName).toBe('Hold');
    expect(getStrategyMetaByAddress(TRAILING, lookup).shortName).toBe('TrailingRange');
    const upper = `0x${VOLATILITY.slice(2).toUpperCase()}` as const;
    expect(upper).not.toBe(VOLATILITY);
    expect(getStrategyMetaByAddress(upper, lookup).name).toBe('VolatilityWidthStrategy');
  });

  test('an unknown address reads as a custom contract and never borrows a known name', () => {
    const meta = getStrategyMetaByAddress('0x1234567890abcdef1234567890abcdef1234abcd', lookup);
    expect(meta.name).toBe('Custom (0x1234…abcd)');
    expect(meta.shortName).toBe('Custom');
    expect(meta.badge).toBe('Custom');
    expect(meta.tagline).toBe('External registered IStrategy contract');
  });
});
