import { describe, expect, test } from 'vitest';
import {
  displaySignedTokenAmount,
  displayTick,
  displayTickPrice,
  displayTickRange,
  displayTokenAmount,
  MINUS,
  typographicMinus,
} from './display';
import { formatTick } from './format';

const E18 = 10n ** 18n;

describe('minus sign', () => {
  test('a real minus (U+2212), only in front', () => {
    expect(MINUS).toBe('−');
    expect(typographicMinus('-0.42%')).toBe('−0.42%');
    expect(typographicMinus('+0.42%')).toBe('+0.42%');
    expect(typographicMinus('0.00%')).toBe('0.00%');
    expect(typographicMinus('a-b')).toBe('a-b');
  });
});

describe('ticks', () => {
  test('signed, with a real minus', () => {
    expect(displayTick(120)).toBe('+120');
    expect(displayTick(0)).toBe('0');
    expect(displayTick(-120)).toBe('−120');
    // formatTick keeps the hyphen: it is the one for input values.
    expect(formatTick(-120)).toBe('-120');
  });

  test('a range reads "a to b"', () => {
    expect(displayTickRange(60, 300)).toBe('+60 to +300');
    expect(displayTickRange(-120, 120)).toBe('−120 to +120');
    expect(displayTickRange(-60, 0)).toBe('−60 to 0');
  });

  test('the price at a tick: 4 decimals around 1, 2 from 100, 6 when tiny', () => {
    expect(displayTickPrice(0)).toBe('1.0000');
    expect(displayTickPrice(60)).toBe('1.0060');
    expect(displayTickPrice(120)).toBe('1.0121');
    expect(displayTickPrice(310)).toBe('1.0315');
    // Below 1 the old formatter switched to 6 decimals; the design keeps 4.
    expect(displayTickPrice(-120)).toBe('0.9881');
    expect(displayTickPrice(-310)).toBe('0.9695');
    expect(displayTickPrice(46055)).toBe('100.01');
    expect(displayTickPrice(92109)).toBe('10,000.99');
    expect(displayTickPrice(-46055)).toBe('0.009999');
    expect(displayTickPrice(-887272)).toBe('0.000000');
    expect(displayTickPrice(Number.NaN)).toBe('—');
  });
});

describe('token amounts', () => {
  test('fixed decimals and grouping by default', () => {
    expect(displayTokenAmount(0n)).toBe('0.0000');
    expect(displayTokenAmount(20n * E18)).toBe('20.0000');
    expect(displayTokenAmount(1000n * E18, { digits: 2 })).toBe('1,000.00');
    expect(displayTokenAmount(1234567890123456789012n)).toBe('1,234.5679');
    expect(displayTokenAmount(0n, { digits: 6 })).toBe('0.000000');
    expect(displayTokenAmount(5n * E18, { digits: 0 })).toBe('5');
  });

  test('fixed: false trims trailing zeros, like the old formatter', () => {
    expect(displayTokenAmount(20n * E18, { fixed: false })).toBe('20');
    expect(displayTokenAmount(0n, { fixed: false })).toBe('0');
    expect(displayTokenAmount(1234567n * 10n ** 15n, { digits: 2, fixed: false })).toBe('1,234.57');
  });

  test('too small to show is said, not rounded to zero', () => {
    expect(displayTokenAmount(1n)).toBe('<0.0001');
    expect(displayTokenAmount(99_999_999_999_999n)).toBe('<0.0001');
    expect(displayTokenAmount(100_000_000_000_000n)).toBe('0.0001');
    expect(displayTokenAmount(5n * 10n ** 15n, { digits: 2 })).toBe('<0.01');
    expect(displayTokenAmount(-1n)).toBe('−<0.0001');
  });

  test('negative amounts use the real minus; digits are clamped to 0..6', () => {
    expect(displayTokenAmount(-25n * 10n ** 16n)).toBe('−0.2500');
    expect(displayTokenAmount(E18, { digits: 9 })).toBe('1.000000');
    expect(displayTokenAmount(E18, { digits: -3 })).toBe('1');
  });

  test('other decimals', () => {
    expect(displayTokenAmount(1_500_000n, { decimals: 6, digits: 2 })).toBe('1.50');
  });
});

describe('signed amounts (gains and losses)', () => {
  test('always signed, five decimals, a bare 0 for exactly zero', () => {
    expect(displaySignedTokenAmount(0n)).toBe('0');
    expect(displaySignedTokenAmount(10n ** 15n)).toBe('+0.00100');
    expect(displaySignedTokenAmount(-25n * 10n ** 16n)).toBe('−0.25000');
    expect(displaySignedTokenAmount(5n)).toBe('+<0.00001');
    expect(displaySignedTokenAmount(5n * 10n ** 16n, { digits: 2 })).toBe('+0.05');
  });
});
