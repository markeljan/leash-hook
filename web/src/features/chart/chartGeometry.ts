/**
 * Geometry and wording of the price chart, as plain functions (no React, no DOM).
 *
 * The rules are the old telemetry chart's: the vertical scale covers the comparison range, every
 * price drawn and the average price, is at least 120 ticks tall and is padded by 14% on each
 * side; points are spaced by their position in the history, not by time; a price is "in range"
 * when it is at or above the lower tick and below the upper tick.
 */
import { displayTick, displayTickPrice, displayTickRange } from '../../lib/display';
import { formatTimestamp } from '../../lib/format';

/** The drawing area. All numbers are SVG user units of a `0 0 width height` viewBox. */
export interface ChartFrame {
  width: number;
  height: number;
  /** The plot box: prices are drawn between these edges. */
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** Right edge of the tick labels beside the plot. */
  yLabelX: number;
  /** Baseline of the labels under the plot. */
  xLabelY: number;
}

/** The artboard's chart: 760 by 280, plot 56..740 by 20..240. */
export const WIDE_FRAME: ChartFrame = {
  width: 760,
  height: 280,
  left: 56,
  right: 740,
  top: 20,
  bottom: 240,
  yLabelX: 46,
  xLabelY: 268,
};

/** The same chart for a narrow box (a phone), so its labels stay readable. */
export const COMPACT_FRAME: ChartFrame = {
  width: 360,
  height: 250,
  left: 46,
  right: 348,
  top: 16,
  bottom: 210,
  yLabelX: 38,
  xLabelY: 238,
};

/** A box narrower than this (CSS px) gets the compact frame. */
export const COMPACT_BELOW_PX = 560;

/** The chart draws the latest prices only; the hook keeps up to 64. */
export const MAX_CHART_POINTS = 20;
/** The scale is never shorter than this many ticks. */
export const MIN_TICK_SPAN = 120;
/** Share of the span added above and below. */
export const DOMAIN_PADDING = 0.14;
/** Tick labels beside the plot, top to bottom. */
export const Y_LABEL_COUNT = 5;

export interface ChartObservation {
  timestamp: number;
  tick: number;
}

export interface PriceChartInput {
  /** Oldest first, as the hook returns them. */
  observations: readonly ChartObservation[];
  /** How many prices the pool has recorded in all; numbers the points within that history. */
  observationCount?: number;
  /** The average price; `null` when the pool has none. */
  twapTick: number | null;
  /** The range being compared (the sandbox range). */
  rangeLower: number;
  rangeUpper: number;
  maxPoints?: number;
  frame?: ChartFrame;
}

export interface ChartPoint {
  /** Position among the points drawn, 0 = oldest drawn. */
  index: number;
  /** Position in the pool's recorded history, 1 = first price ever kept. */
  number: number;
  x: number;
  y: number;
  tick: number;
  timestamp: number;
  inRange: boolean;
  isLatest: boolean;
}

export interface ChartAxisLabel {
  tick: number;
  y: number;
}

export interface ChartTimeLabel {
  index: number;
  number: number;
  timestamp: number;
  x: number;
  anchor: 'start' | 'middle' | 'end';
}

export interface PriceChartGeometry {
  frame: ChartFrame;
  points: ChartPoint[];
  /** `points` attribute of the price polyline. */
  linePoints: string;
  domain: { min: number; max: number };
  band: { top: number; bottom: number; height: number };
  /** `null` when there is no average price. */
  twapY: number | null;
  /** Top to bottom. */
  yLabels: ChartAxisLabel[];
  xLabels: ChartTimeLabel[];
  /** Prices the pool has recorded in all (never less than the points drawn). */
  total: number;
  outOfRangeCount: number;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Lower tick inclusive, upper tick exclusive: the contract's own test. */
export function isTickInRange(tick: number, rangeLower: number, rangeUpper: number): boolean {
  return tick >= rangeLower && tick < rangeUpper;
}

/** The vertical scale: range, prices and average price, at least 120 ticks, padded by 14%. */
export function tickDomain(
  ticks: readonly number[],
  twapTick: number | null,
  rangeLower: number,
  rangeUpper: number,
): { min: number; max: number } {
  let minTick = Math.min(rangeLower, rangeUpper);
  let maxTick = Math.max(rangeLower, rangeUpper);
  for (const tick of ticks) {
    if (tick < minTick) minTick = tick;
    if (tick > maxTick) maxTick = tick;
  }
  if (twapTick !== null) {
    if (twapTick < minTick) minTick = twapTick;
    if (twapTick > maxTick) maxTick = twapTick;
  }
  const rawSpan = Math.max(maxTick - minTick, MIN_TICK_SPAN);
  const padTicks = Math.ceil(rawSpan * DOMAIN_PADDING);
  return { min: minTick - padTicks, max: maxTick + padTicks };
}

/** Everything the chart draws; `null` when there is no price to draw. */
export function buildPriceChart(input: PriceChartInput): PriceChartGeometry | null {
  const frame = input.frame ?? WIDE_FRAME;
  const maxPoints = Math.max(1, input.maxPoints ?? MAX_CHART_POINTS);
  const all = input.observations;
  if (all.length === 0) return null;

  const drawn = all.slice(-maxPoints);
  const total = Math.max(input.observationCount ?? all.length, all.length);
  // The hook returns the newest prices, so the last one is number `total`.
  const firstNumber = total - drawn.length + 1;

  const { rangeLower, rangeUpper, twapTick } = input;
  const domain = tickDomain(
    drawn.map((observation) => observation.tick),
    twapTick,
    rangeLower,
    rangeUpper,
  );
  const span = domain.max - domain.min;
  const plotWidth = frame.right - frame.left;
  const plotHeight = frame.bottom - frame.top;

  const toX = (index: number) =>
    drawn.length === 1
      ? frame.left + plotWidth / 2
      : frame.left + (index / (drawn.length - 1)) * plotWidth;
  const toY = (tick: number) => frame.bottom - ((tick - domain.min) / span) * plotHeight;

  const points: ChartPoint[] = drawn.map((observation, index) => ({
    index,
    number: firstNumber + index,
    x: round2(toX(index)),
    y: round2(toY(observation.tick)),
    tick: observation.tick,
    timestamp: observation.timestamp,
    inRange: isTickInRange(observation.tick, rangeLower, rangeUpper),
    isLatest: index === drawn.length - 1,
  }));

  const bandTop = round2(toY(Math.max(rangeLower, rangeUpper)));
  const bandBottom = round2(toY(Math.min(rangeLower, rangeUpper)));

  const yLabels: ChartAxisLabel[] = [];
  for (let step = Y_LABEL_COUNT - 1; step >= 0; step -= 1) {
    const tick = Math.round(domain.min + (span * step) / (Y_LABEL_COUNT - 1));
    yLabels.push({ tick, y: round2(toY(tick)) });
  }

  const last = points.length - 1;
  const xLabels: ChartTimeLabel[] = [];
  const wanted: [number, ChartTimeLabel['anchor']][] =
    points.length === 1
      ? [[0, 'middle']]
      : [
          [0, 'start'],
          [Math.floor(last / 2), 'middle'],
          [last, 'end'],
        ];
  for (const [index, anchor] of wanted) {
    const point = points[index];
    if (!point || xLabels.some((label) => label.index === index)) continue;
    xLabels.push({
      index,
      number: point.number,
      timestamp: point.timestamp,
      x: point.x,
      anchor,
    });
  }

  return {
    frame,
    points,
    linePoints: points.map((point) => `${point.x},${point.y}`).join(' '),
    domain,
    band: { top: bandTop, bottom: bandBottom, height: Math.max(1, round2(bandBottom - bandTop)) },
    twapY: twapTick === null ? null : round2(toY(twapTick)),
    yLabels,
    xLabels,
    total,
    outOfRangeCount: points.filter((point) => !point.inRange).length,
  };
}

/** The point closest to a horizontal position (SVG user units). `-1` with no points. */
export function nearestPointIndex(points: readonly ChartPoint[], x: number): number {
  let best = -1;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const point of points) {
    const distance = Math.abs(point.x - x);
    if (distance < bestDistance) {
      best = point.index;
      bestDistance = distance;
    }
  }
  return best;
}

/** "#7 · 08:53:20": a point's place in the history and when its block closed (local time). */
export function pointLabel(point: Pick<ChartPoint, 'number' | 'timestamp'>): string {
  return `#${point.number} · ${formatTimestamp(point.timestamp)}`;
}

/** The readout beside the heading: place, time, tick and the price at that tick. */
export function pointReadout(point: ChartPoint): string {
  return `${pointLabel(point)} · tick ${displayTick(point.tick)} · ${displayTickPrice(point.tick)}`;
}

/** The same readout as one spoken sentence, with the in-range verdict in words. */
export function pointSentence(point: ChartPoint): string {
  return `Price ${point.number}, ${formatTimestamp(point.timestamp)}: tick ${displayTick(point.tick)}, price ${displayTickPrice(point.tick)}, ${point.inRange ? 'in range' : 'out of range'}.`;
}

export interface ChartSummaryInput {
  twapTick: number | null;
  hasTwap: boolean;
  rangeLower: number;
  rangeUpper: number;
}

/** What the chart shows, in words: the accessible name of the drawing. */
export function describePriceChart(chart: PriceChartGeometry, input: ChartSummaryInput): string {
  const { points, outOfRangeCount } = chart;
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return 'No prices recorded yet.';

  const range = displayTickRange(input.rangeLower, input.rangeUpper);
  const sentences: string[] = [];

  if (points.length === 1) {
    sentences.push(
      'Chart of the only closing price recorded so far.',
      `It closed at tick ${displayTick(last.tick)}, ${last.inRange ? 'inside' : 'outside'} the ${range} range.`,
    );
  } else {
    sentences.push(`Line chart of the last ${points.length} closing prices.`);

    const moved = points.some((point) => point.tick !== first.tick);
    let movement: string;
    if (!moved) movement = `Price stayed at tick ${displayTick(first.tick)}`;
    else if (last.tick > first.tick)
      movement = `Price rose from tick ${displayTick(first.tick)} to ${displayTick(last.tick)}`;
    else if (last.tick < first.tick)
      movement = `Price fell from tick ${displayTick(first.tick)} to ${displayTick(last.tick)}`;
    else movement = `Price moved and came back to tick ${displayTick(first.tick)}`;

    if (outOfRangeCount === 0) {
      sentences.push(`${movement} and stayed inside the ${range} range.`);
    } else if (outOfRangeCount === points.length) {
      sentences.push(`${movement} and closed outside the ${range} range in every block.`);
    } else if (outOfRangeCount === 1) {
      const outside = points.find((point) => !point.inRange);
      sentences.push(
        `${movement} and stayed inside the ${range} range except for one block at ${displayTick(outside?.tick ?? last.tick)}.`,
      );
    } else {
      sentences.push(
        `${movement} and closed outside the ${range} range in ${outOfRangeCount} of ${points.length} blocks.`,
      );
    }
  }

  if (input.twapTick !== null) {
    sentences.push(
      input.hasTwap
        ? `The average price sits at tick ${displayTick(input.twapTick)}.`
        : `The average price is still warming up, at tick ${displayTick(input.twapTick)}.`,
    );
  }
  return sentences.join(' ');
}

/** "Showing the latest 20 of 48 prices, oldest to newest." */
export function chartCountSentence(drawn: number, total: number): string {
  if (drawn <= 0) return 'No prices recorded yet.';
  if (drawn === 1 && total <= 1) return 'Showing the only price recorded so far.';
  if (drawn >= total) return `Showing all ${drawn} recorded prices, oldest to newest.`;
  return `Showing the latest ${drawn} of ${total} prices, oldest to newest.`;
}
