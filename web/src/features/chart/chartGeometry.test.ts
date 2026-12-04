import { describe, expect, test } from 'vitest';
import { displayTickPrice } from '../../lib/display';
import { formatTimestamp } from '../../lib/format';
import {
  buildPriceChart,
  COMPACT_FRAME,
  chartCountSentence,
  describePriceChart,
  isTickInRange,
  MAX_CHART_POINTS,
  nearestPointIndex,
  pointLabel,
  pointReadout,
  pointSentence,
  tickDomain,
  WIDE_FRAME,
} from './chartGeometry';

/** Observations one second apart, oldest first. */
function series(ticks: number[], start = 1_700_000_000) {
  return ticks.map((tick, index) => ({ timestamp: start + index, tick }));
}

const RANGE = { rangeLower: -120, rangeUpper: 120 };

describe('tickDomain (the old chart rule)', () => {
  test('covers the range and pads 14% of the span on each side, rounded up', () => {
    // span 240, pad ceil(33.6) = 34
    expect(tickDomain([0, 60, -60], null, -120, 120)).toEqual({ min: -154, max: 154 });
  });

  test('is never shorter than 120 ticks before padding', () => {
    // raw span 60 counts as 120, pad ceil(16.8) = 17
    expect(tickDomain([10], null, 0, 60)).toEqual({ min: -17, max: 77 });
  });

  test('stretches to prices and to the average price outside the range', () => {
    // 330 - (-120) = 450; 450 * 0.14 is 63.00000000000001 in floating point, so the old
    // Math.ceil gave 64. Kept as it was.
    expect(tickDomain([330], null, -120, 120)).toEqual({ min: -184, max: 394 });
    // -300 .. 120 = 420, pad ceil(58.8) = 59
    expect(tickDomain([0], -300, -120, 120)).toEqual({ min: -359, max: 179 });
  });

  test('accepts a range given upside down', () => {
    expect(tickDomain([], null, 120, -120)).toEqual({ min: -154, max: 154 });
  });
});

describe('isTickInRange', () => {
  test('lower tick inclusive, upper tick exclusive', () => {
    expect(isTickInRange(-120, -120, 120)).toBe(true);
    expect(isTickInRange(119, -120, 120)).toBe(true);
    expect(isTickInRange(120, -120, 120)).toBe(false);
    expect(isTickInRange(-121, -120, 120)).toBe(false);
  });
});

describe('buildPriceChart', () => {
  test('nothing to draw without a price', () => {
    expect(buildPriceChart({ observations: [], twapTick: null, ...RANGE })).toBeNull();
  });

  test('uses the artboard frame: plot 56..740 by 20..240 in a 760 by 280 box', () => {
    const chart = buildPriceChart({ observations: series([0, 60, -60]), twapTick: 0, ...RANGE });
    expect(chart?.frame).toBe(WIDE_FRAME);
    expect(WIDE_FRAME).toMatchObject({
      width: 760,
      height: 280,
      left: 56,
      right: 740,
      top: 20,
      bottom: 240,
    });
  });

  test('spaces points by position, not by time', () => {
    const observations = [
      { timestamp: 100, tick: 0 },
      { timestamp: 101, tick: 60 },
      { timestamp: 9_000, tick: -60 },
    ];
    const chart = buildPriceChart({ observations, twapTick: null, ...RANGE });
    expect(chart?.points.map((point) => point.x)).toEqual([56, 398, 740]);
  });

  test('a single price sits in the middle and has one centred label', () => {
    const chart = buildPriceChart({ observations: series([30]), twapTick: null, ...RANGE });
    expect(chart?.points).toHaveLength(1);
    expect(chart?.points[0]).toMatchObject({ x: 398, isLatest: true, number: 1 });
    expect(chart?.xLabels).toEqual([
      { index: 0, number: 1, timestamp: 1_700_000_000, x: 398, anchor: 'middle' },
    ]);
  });

  test('maps the top of the scale to the top of the plot and the bottom to the bottom', () => {
    // domain -154 .. 154: tick 0 is the middle of the plot
    const flat = buildPriceChart({ observations: series([0, 0]), twapTick: 0, ...RANGE });
    expect(flat?.domain).toEqual({ min: -154, max: 154 });
    expect(flat?.points[0]?.y).toBe(130);
    expect(flat?.twapY).toBe(130);
    // band from +120 (top) to -120 (bottom): 130 -/+ 120/308*220
    expect(flat?.band.top).toBeCloseTo(130 - (120 / 308) * 220, 1);
    expect(flat?.band.bottom).toBeCloseTo(130 + (120 / 308) * 220, 1);
    expect(flat?.band.height).toBeCloseTo((240 / 308) * 220, 1);
  });

  test('a range with no height still draws a 1 unit band', () => {
    const chart = buildPriceChart({
      observations: series([0, 10]),
      twapTick: null,
      rangeLower: 60,
      rangeUpper: 60,
    });
    expect(chart?.band.height).toBe(1);
  });

  test('five tick labels from the top of the scale to the bottom, rounded to whole ticks', () => {
    const chart = buildPriceChart({ observations: series([0, 0]), twapTick: null, ...RANGE });
    expect(chart?.yLabels.map((label) => label.tick)).toEqual([154, 77, 0, -77, -154]);
    expect(chart?.yLabels[0]?.y).toBe(20);
    expect(chart?.yLabels[2]?.y).toBe(130);
    expect(chart?.yLabels[4]?.y).toBe(240);
  });

  test('marks each point in or out of the range and counts the ones outside', () => {
    const chart = buildPriceChart({
      observations: series([-120, 119, 120, 300]),
      twapTick: null,
      ...RANGE,
    });
    expect(chart?.points.map((point) => point.inRange)).toEqual([true, true, false, false]);
    expect(chart?.outOfRangeCount).toBe(2);
    expect(chart?.points.map((point) => point.isLatest)).toEqual([false, false, false, true]);
  });

  test('draws only the latest 20 and numbers them within the recorded history', () => {
    const ticks = Array.from({ length: 50 }, (_, index) => index);
    const chart = buildPriceChart({
      observations: series(ticks),
      observationCount: 50,
      twapTick: null,
      ...RANGE,
    });
    expect(chart?.points).toHaveLength(MAX_CHART_POINTS);
    expect(chart?.points[0]).toMatchObject({ index: 0, number: 31, tick: 30 });
    expect(chart?.points[19]).toMatchObject({ index: 19, number: 50, tick: 49, isLatest: true });
    expect(chart?.total).toBe(50);
    // the scale follows the points drawn, not the ones left out
    expect(chart?.domain.min).toBe(-120 - 34);
  });

  test('numbers follow the history count when the pool has recorded more than it returns', () => {
    const chart = buildPriceChart({
      observations: series([1, 2, 3]),
      observationCount: 200,
      twapTick: null,
      ...RANGE,
    });
    expect(chart?.points.map((point) => point.number)).toEqual([198, 199, 200]);
    expect(chart?.total).toBe(200);
  });

  test('a count smaller than the prices in hand is ignored', () => {
    const chart = buildPriceChart({
      observations: series([1, 2, 3]),
      observationCount: 0,
      twapTick: null,
      ...RANGE,
    });
    expect(chart?.points.map((point) => point.number)).toEqual([1, 2, 3]);
    expect(chart?.total).toBe(3);
  });

  test('labels the first, middle and last point, without repeats', () => {
    const seven = buildPriceChart({
      observations: series([1, 2, 3, 4, 5, 6, 7]),
      twapTick: null,
      ...RANGE,
    });
    expect(seven?.xLabels.map((label) => [label.index, label.anchor])).toEqual([
      [0, 'start'],
      [3, 'middle'],
      [6, 'end'],
    ]);
    const two = buildPriceChart({ observations: series([1, 2]), twapTick: null, ...RANGE });
    expect(two?.xLabels.map((label) => [label.index, label.anchor])).toEqual([
      [0, 'start'],
      [1, 'end'],
    ]);
  });

  test('the polyline visits every point in order', () => {
    const chart = buildPriceChart({ observations: series([0, 0, 0]), twapTick: null, ...RANGE });
    expect(chart?.linePoints).toBe('56,130 398,130 740,130');
  });

  test('no average price, no line', () => {
    const chart = buildPriceChart({ observations: series([0]), twapTick: null, ...RANGE });
    expect(chart?.twapY).toBeNull();
  });

  test('the compact frame keeps every point inside its own plot', () => {
    const chart = buildPriceChart({
      observations: series([0, 400, -400]),
      twapTick: 10,
      ...RANGE,
      frame: COMPACT_FRAME,
    });
    expect(chart?.points.map((point) => point.x)).toEqual([46, 197, 348]);
    for (const point of chart?.points ?? []) {
      expect(point.y).toBeGreaterThanOrEqual(COMPACT_FRAME.top);
      expect(point.y).toBeLessThanOrEqual(COMPACT_FRAME.bottom);
    }
  });
});

describe('nearestPointIndex', () => {
  const chart = buildPriceChart({ observations: series([0, 0, 0]), twapTick: null, ...RANGE });
  const points = chart?.points ?? [];

  test('picks the closest point to a horizontal position', () => {
    expect(nearestPointIndex(points, 0)).toBe(0);
    expect(nearestPointIndex(points, 226)).toBe(0);
    expect(nearestPointIndex(points, 228)).toBe(1);
    expect(nearestPointIndex(points, 9_999)).toBe(2);
  });

  test('is -1 with nothing to pick', () => {
    expect(nearestPointIndex([], 100)).toBe(-1);
  });
});

describe('wording', () => {
  test('the readout names the place in the history, the time, the tick and its price', () => {
    const chart = buildPriceChart({
      observations: series([30, -90]),
      observationCount: 9,
      twapTick: null,
      ...RANGE,
    });
    const [first, last] = chart?.points ?? [];
    if (!first || !last) throw new Error('two points expected');
    expect(pointLabel(first)).toBe(`#8 · ${formatTimestamp(1_700_000_000)}`);
    expect(pointReadout(first)).toBe(
      `#8 · ${formatTimestamp(1_700_000_000)} · tick +30 · ${displayTickPrice(30)}`,
    );
    expect(pointReadout(last)).toBe(
      `#9 · ${formatTimestamp(1_700_000_001)} · tick −90 · ${displayTickPrice(-90)}`,
    );
    expect(pointSentence(last)).toBe(
      `Price 9, ${formatTimestamp(1_700_000_001)}: tick −90, price ${displayTickPrice(-90)}, in range.`,
    );
  });

  function summary(ticks: number[], twapTick: number | null = 30, hasTwap = true) {
    const chart = buildPriceChart({ observations: series(ticks), twapTick, ...RANGE });
    if (!chart) throw new Error('chart expected');
    return describePriceChart(chart, { twapTick, hasTwap, ...RANGE });
  }

  test('a rise that stays in range', () => {
    expect(summary([-90, 0, 90])).toBe(
      'Line chart of the last 3 closing prices. Price rose from tick −90 to +90 and stayed inside the −120 to +120 range. The average price sits at tick +30.',
    );
  });

  test('a fall with one block outside', () => {
    expect(summary([90, 150, 30])).toBe(
      'Line chart of the last 3 closing prices. Price fell from tick +90 to +30 and stayed inside the −120 to +120 range except for one block at +150. The average price sits at tick +30.',
    );
  });

  test('several blocks outside, all outside, flat, and there and back', () => {
    expect(summary([0, 150, 180, 30], null)).toBe(
      'Line chart of the last 4 closing prices. Price rose from tick 0 to +30 and closed outside the −120 to +120 range in 2 of 4 blocks.',
    );
    expect(summary([300, 360], null)).toBe(
      'Line chart of the last 2 closing prices. Price rose from tick +300 to +360 and closed outside the −120 to +120 range in every block.',
    );
    expect(summary([60, 60], null)).toBe(
      'Line chart of the last 2 closing prices. Price stayed at tick +60 and stayed inside the −120 to +120 range.',
    );
    expect(summary([60, 0, 60], null)).toBe(
      'Line chart of the last 3 closing prices. Price moved and came back to tick +60 and stayed inside the −120 to +120 range.',
    );
  });

  test('one price only, and an average that is still warming up', () => {
    expect(summary([150], 150, false)).toBe(
      'Chart of the only closing price recorded so far. It closed at tick +150, outside the −120 to +120 range. The average price is still warming up, at tick +150.',
    );
  });

  test('the count sentence', () => {
    expect(chartCountSentence(20, 50)).toBe(
      'Showing the latest 20 of 50 prices, oldest to newest.',
    );
    expect(chartCountSentence(7, 7)).toBe('Showing all 7 recorded prices, oldest to newest.');
    expect(chartCountSentence(1, 1)).toBe('Showing the only price recorded so far.');
    expect(chartCountSentence(1, 300)).toBe(
      'Showing the latest 1 of 300 prices, oldest to newest.',
    );
    expect(chartCountSentence(0, 0)).toBe('No prices recorded yet.');
  });
});
