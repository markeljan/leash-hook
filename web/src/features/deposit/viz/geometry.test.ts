import { describe, expect, test } from 'vitest';
import { DEFAULT_GUARDRAILS, GUARDRAIL_PRESETS } from '../../../lib/guardrails';
import { tokenPrices } from '../../../lib/usd';
import { amountTextValue, depositUsd } from '../model';
import {
  describePart,
  layoutDiagram,
  MAX_DOTS,
  neededHalfSpan,
  presetHalfSpan,
} from './guardrailGeometry';
import {
  BUILDER_FRAME,
  builderDomain,
  buildRangeBuilder,
  centerOn,
  keyStep,
  lethUsdAtTick,
  moveSide,
  resize,
  shiftRange,
  tickAtY,
} from './rangeBuilderGeometry';

const RANGE = { tickLower: -120, tickUpper: 120 };

describe('range builder geometry', () => {
  const input = { ticks: [0, 60, 180], price: 180, twapTick: 60, ...RANGE, spacing: 60 };

  test('the domain holds every price, the average and the range, and is never too short', () => {
    const [lo, hi] = builderDomain(input);
    expect(lo).toBeLessThan(-120);
    expect(hi).toBeGreaterThan(180);
    expect(hi - lo).toBeGreaterThanOrEqual(600);
  });

  test('higher ticks are drawn higher; the band sits between the handles', () => {
    const g = buildRangeBuilder(input);
    expect(g.upperY).toBeLessThan(g.lowerY);
    expect(g.priceY).toBeLessThan(g.twapY ?? 0);
    expect(g.points).toHaveLength(3);
    expect(g.points[2]?.x).toBe(BUILDER_FRAME.right);
    expect(g.grid.every((line) => line.tick % 60 === 0)).toBe(true);
  });

  test('a point of the drawing maps back to a tick snapped to the spacing', () => {
    const g = buildRangeBuilder(input);
    expect(tickAtY(g.upperY, g.domain, 60)).toBe(120);
    expect(tickAtY(g.upperY - 3, g.domain, 60)).toBe(120);
    expect(tickAtY(g.lowerY, g.domain, 60)).toBe(-120);
    expect(Math.abs(tickAtY(g.lowerY + 7, g.domain, 60) % 60)).toBe(0);
  });

  test('a side snaps and never crosses the other', () => {
    expect(moveSide(RANGE, 'upper', 205, 60)).toEqual({ tickLower: -120, tickUpper: 180 });
    expect(moveSide(RANGE, 'upper', -500, 60)).toEqual({ tickLower: -120, tickUpper: -60 });
    expect(moveSide(RANGE, 'lower', 500, 60)).toEqual({ tickLower: 60, tickUpper: 120 });
    expect(moveSide(RANGE, 'lower', -10_000_000, 60).tickLower).toBe(-887_220);
  });

  test('the band moves whole, snapped, keeping its width', () => {
    expect(shiftRange(RANGE, 70, 60)).toEqual({ tickLower: -60, tickUpper: 180 });
    expect(shiftRange(RANGE, -10_000_000, 60)).toEqual({
      tickLower: -887_220,
      tickUpper: -886_980,
    });
  });

  test('keys: arrows one spacing, Shift and Page keys ten', () => {
    expect(keyStep('ArrowUp', false)).toBe(1);
    expect(keyStep('ArrowLeft', false)).toBe(-1);
    expect(keyStep('ArrowDown', true)).toBe(-10);
    expect(keyStep('PageUp', false)).toBe(10);
    expect(keyStep('a', false)).toBeNull();
  });

  test('quick buttons stay inside the width rules', () => {
    expect(centerOn(RANGE, 180, 60, 120, 600)).toEqual({ tickLower: 60, tickUpper: 300 });
    expect(resize(RANGE, -1, 60, 120, 600)).toEqual({ tickLower: -60, tickUpper: 60 });
    expect(resize({ tickLower: -60, tickUpper: 60 }, -1, 60, 120, 600)).toEqual({
      tickLower: -60,
      tickUpper: 60,
    });
    expect(resize(RANGE, 1, 60, 120, 600)).toEqual({ tickLower: -180, tickUpper: 180 });
    expect(resize({ tickLower: -300, tickUpper: 300 }, 1, 60, 120, 600)).toEqual({
      tickLower: -300,
      tickUpper: 300,
    });
  });

  test('LETH in USD is anchored to the pool price at the price now and falls as the tick rises', () => {
    // Anchored at the pool price, every tick reads the pool price there: 1 / 1.0001^tick.
    const anchor = -76_020;
    const usdAtAnchor = 1 / 1.0001 ** anchor;
    expect(lethUsdAtTick(-75_000, anchor, usdAtAnchor)).toBeCloseTo(1 / 1.0001 ** -75_000, 6);
    expect(lethUsdAtTick(180, 180, 2000)).toBe(2000);
    expect(lethUsdAtTick(1180, 180, 2000)).toBeCloseTo(2000 / 1.0001 ** 1000, 6);
    expect(lethUsdAtTick(-820, 180, 2000)).toBeGreaterThan(2000);
    expect(lethUsdAtTick(0, null, 2000)).toBeNull();
    expect(lethUsdAtTick(0, 0, null)).toBeNull();
  });
});

describe('guardrails diagram layout', () => {
  const input = { rails: DEFAULT_GUARDRAILS, ...RANGE, price: 0, twapTick: 0 };

  test('nested bands around the middle of the range', () => {
    const layout = layoutDiagram(input, 600);
    expect(layout.widest).toEqual({ left: 25, width: 50 });
    expect(layout.narrowest).toEqual({ left: 45, width: 10 });
    expect(layout.range).toEqual({ left: 40, width: 20 });
    expect(layout.drift).toEqual({ left: 0, width: 100 });
    expect(layout.twapWindow?.left).toBeCloseTo(50 - 400 / 12, 9);
    expect(layout.twapWindow?.width).toBeCloseTo(800 / 12, 9);
    expect(layout.twapAt).toBe(50);
    expect(layout.dots).toBe(4);
    expect(layout.deployed).toBe(50);
  });

  test('the average-price rule at 0 is off; moves past the cap become "+N"', () => {
    const layout = layoutDiagram({
      ...input,
      rails: { ...DEFAULT_GUARDRAILS, maxTwapDeviation: 0, maxMovesPerDay: 20 },
    });
    expect(layout.twapWindow).toBeNull();
    expect(layout.dots).toBe(MAX_DOTS);
    expect(layout.moreDots).toBe(20 - MAX_DOTS);
  });

  test('presets share one scale that fits all of them, in round steps', () => {
    const shared = presetHalfSpan(GUARDRAIL_PRESETS);
    for (const preset of GUARDRAIL_PRESETS) {
      const need = neededHalfSpan({ ...preset, price: null, twapTick: null });
      expect(shared).toBeGreaterThanOrEqual(need);
    }
    expect(shared % 300).toBe(0);
  });

  test('each part has its own scale, so a narrow band is not lost next to a wide drift', () => {
    const width = neededHalfSpan(input, 'width');
    const drift = neededHalfSpan(input, 'drift');
    expect(width).toBe(600);
    expect(drift).toBe(900);
    expect(neededHalfSpan(input)).toBe(900);
    expect(layoutDiagram(input, width).widest).toEqual({ left: 25, width: 50 });
    // The price now stays on the scale of the width strip.
    expect(neededHalfSpan({ ...input, price: 900 }, 'width')).toBe(1200);
  });

  test('sentences', () => {
    expect(describePart('width', input)).toBe('Width allowed 120 to 600 ticks; your range is 240.');
    expect(
      describePart('moves', { ...input, rails: { ...DEFAULT_GUARDRAILS, maxMovesPerDay: 0 } }),
    ).toBe('Moves paused.');
    expect(describePart('deploy', input)).toBe('At least 50% stays working.');
  });
});

describe('deposit in USD', () => {
  test('amount text: blank is zero, anything else that is not a plain number is null', () => {
    expect(amountTextValue('')).toBe(0);
    expect(amountTextValue(' 2.5 ')).toBe(2.5);
    expect(amountTextValue('.5')).toBe(0.5);
    expect(amountTextValue('1,000')).toBeNull();
    expect(amountTextValue('-1')).toBeNull();
    expect(amountTextValue('.')).toBeNull();
  });

  test('LUSD at $1, LETH at the pool price; no total without a pool price', () => {
    // LUSD is token 0, LETH token 1: 1 LETH = 1 / 1.0001^tick LUSD.
    const tick = -76_012;
    const leth = 1 / 1.0001 ** tick;
    const prices = tokenPrices({ token0Symbol: 'LUSD', token1Symbol: 'LETH', tick, ethUsd: null });
    const priced = depositUsd({ amount0: '10', amount1: '2' }, 'LUSD', 'LETH', prices);
    expect(priced.usd0).toBe(10);
    expect(priced.usd1).toBeCloseTo(2 * leth, 9);
    expect(priced.total).toBeCloseTo(10 + 2 * leth, 9);
    // Balanced in USD: amounts at the pool price are worth the same on both sides.
    const balanced = depositUsd({ amount0: String(leth), amount1: '1' }, 'LUSD', 'LETH', prices);
    expect(balanced.usd0).toBeCloseTo(balanced.usd1 ?? 0, 9);
    // The ETH price alone does not price LETH.
    const noTick = tokenPrices({
      token0Symbol: 'LUSD',
      token1Symbol: 'LETH',
      tick: null,
      ethUsd: 2000,
    });
    expect(depositUsd({ amount0: '10', amount1: '2' }, 'LUSD', 'LETH', noTick)).toEqual({
      usd0: 10,
      usd1: null,
      total: null,
    });
    expect(depositUsd({ amount0: '10', amount1: '2' }, 'LUSD', 'LETH', null)).toEqual({
      usd0: null,
      usd1: null,
      total: null,
    });
    expect(depositUsd({ amount0: 'x', amount1: '2' }, 'LUSD', 'LETH', prices).total).toBeNull();
  });
});
