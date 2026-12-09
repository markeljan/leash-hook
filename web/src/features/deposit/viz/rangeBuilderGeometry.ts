/**
 * Geometry of the range builder on "Open a position": recent prices as a line over time, the
 * average price, the price now and the chosen range as a band with two handles. Plain functions
 * (no React, no DOM), so the drawing, the drag and the keyboard all share one set of rules.
 *
 * The vertical axis is the tick (higher tick on top); points are spaced by their position in the
 * history, as on the price chart. Ticks always snap to the pool's tick spacing.
 */
import {
  clampCenteredRange,
  maxUsableTick,
  minUsableTick,
  snapTick,
} from '../../../lib/guardrails';
import { extent, linearScale } from '../../../ui/charts';

export interface BuilderFrame {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** 760 by 260; the right side leaves room for the handle tags. */
export const BUILDER_FRAME: BuilderFrame = {
  width: 760,
  height: 260,
  left: 12,
  right: 600,
  top: 14,
  bottom: 246,
};

/** The same for a narrow box (a phone): taller for its width, room for the tags kept. */
export const BUILDER_FRAME_NARROW: BuilderFrame = {
  width: 360,
  height: 240,
  left: 8,
  right: 220,
  top: 14,
  bottom: 226,
};

/** A box narrower than this (CSS px) gets the narrow frame. */
export const BUILDER_NARROW_BELOW_PX = 520;

/** The builder draws the latest prices only. */
export const BUILDER_MAX_POINTS = 40;
/** The scale is never shorter than this many ticks. */
export const BUILDER_MIN_SPAN = 600;

export interface BuilderInput {
  /** Oldest first. */
  ticks: readonly number[];
  price: number | null;
  twapTick: number | null;
  tickLower: number;
  tickUpper: number;
  spacing: number;
  frame?: BuilderFrame;
}

export interface BuilderPoint {
  x: number;
  y: number;
  tick: number;
}

export interface BuilderGeometry {
  frame: BuilderFrame;
  /** Tick domain, bottom to top. */
  domain: readonly [number, number];
  points: BuilderPoint[];
  /** "x,y x,y" for a polyline. */
  linePoints: string;
  priceY: number | null;
  twapY: number | null;
  lowerY: number;
  upperY: number;
  /** Grid lines with their tick, top to bottom. */
  grid: { tick: number; y: number }[];
}

/** The tick domain: every price drawn, the average, the range, padded, never too short. */
export function builderDomain(input: Omit<BuilderInput, 'frame'>): [number, number] {
  const values = [...input.ticks.slice(-BUILDER_MAX_POINTS), input.tickLower, input.tickUpper];
  if (input.price !== null) values.push(input.price);
  if (input.twapTick !== null) values.push(input.twapTick);
  let [lo, hi] = extent(values, 0.35);
  const span = Math.max(BUILDER_MIN_SPAN, input.spacing * 8);
  if (hi - lo < span) {
    const mid = (lo + hi) / 2;
    lo = mid - span / 2;
    hi = mid + span / 2;
  }
  return [lo, hi];
}

/** Everything the builder draws. Pass `domain` to hold the scale still (while dragging). */
export function buildRangeBuilder(
  input: BuilderInput,
  domain: readonly [number, number] = builderDomain(input),
): BuilderGeometry {
  const frame = input.frame ?? BUILDER_FRAME;
  const [lo, hi] = domain;
  const y = linearScale(lo, hi, frame.bottom, frame.top);
  const ticks = input.ticks.slice(-BUILDER_MAX_POINTS);
  const x = linearScale(0, Math.max(1, ticks.length - 1), frame.left, frame.right);
  const points = ticks.map((tick, index) => ({
    x: ticks.length === 1 ? frame.right : x(index),
    y: y(tick),
    tick,
  }));
  const step = niceStep((hi - lo) / 6, input.spacing);
  const grid: { tick: number; y: number }[] = [];
  for (let tick = Math.ceil(lo / step) * step; tick <= hi; tick += step) {
    grid.unshift({ tick, y: y(tick) });
  }
  return {
    frame,
    domain: [lo, hi],
    points,
    linePoints: points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' '),
    priceY: input.price === null ? null : y(input.price),
    twapY: input.twapTick === null ? null : y(input.twapTick),
    lowerY: y(Math.min(input.tickLower, input.tickUpper)),
    upperY: y(Math.max(input.tickLower, input.tickUpper)),
    grid,
  };
}

/** A grid step that is a multiple of the spacing and a round number of ticks. */
function niceStep(raw: number, spacing: number): number {
  const s = spacing > 0 ? spacing : 60;
  for (const mult of [1, 2, 3, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000]) {
    if (s * mult >= raw) return s * mult;
  }
  return s * 10_000;
}

/** The tick under a point of the drawing (SVG units), snapped to the spacing. */
export function tickAtY(
  yPx: number,
  domain: readonly [number, number],
  spacing: number,
  frame: BuilderFrame = BUILDER_FRAME,
): number {
  const y = linearScale(domain[0], domain[1], frame.bottom, frame.top);
  return snapTick(y.invert(yPx), spacing);
}

export type Side = 'lower' | 'upper';

/**
 * Move one side of the range to `tick`: snapped, inside the usable ticks, and never crossing the
 * other side (at least one spacing apart).
 */
export function moveSide(
  range: { tickLower: number; tickUpper: number },
  side: Side,
  tick: number,
  spacing: number,
): { tickLower: number; tickUpper: number } {
  const s = spacing > 0 ? spacing : 60;
  const snapped = snapTick(tick, s);
  if (side === 'lower') {
    const max = range.tickUpper - s;
    return { ...range, tickLower: Math.max(minUsableTick(s), Math.min(max, snapped)) };
  }
  const min = range.tickLower + s;
  return { ...range, tickUpper: Math.min(maxUsableTick(s), Math.max(min, snapped)) };
}

/** Shift the whole range by `delta` ticks (snapped), keeping its width. */
export function shiftRange(
  range: { tickLower: number; tickUpper: number },
  delta: number,
  spacing: number,
): { tickLower: number; tickUpper: number } {
  const s = spacing > 0 ? spacing : 60;
  const step = snapTick(delta, s);
  const width = range.tickUpper - range.tickLower;
  const lower = Math.max(
    minUsableTick(s),
    Math.min(maxUsableTick(s) - width, range.tickLower + step),
  );
  return { tickLower: lower, tickUpper: lower + width };
}

/** Keyboard steps of a handle, in spacings. Arrows 1, Page keys and Shift+arrows 10. */
export function keyStep(key: string, shift: boolean): number | null {
  const big = shift ? 10 : 1;
  switch (key) {
    case 'ArrowUp':
    case 'ArrowRight':
      return big;
    case 'ArrowDown':
    case 'ArrowLeft':
      return -big;
    case 'PageUp':
      return 10;
    case 'PageDown':
      return -10;
    default:
      return null;
  }
}

/** "Center on price": same width (inside the width rules), around the price. */
export function centerOn(
  range: { tickLower: number; tickUpper: number },
  center: number,
  spacing: number,
  minWidth: number,
  maxWidth: number,
) {
  return clampCenteredRange(center, range.tickUpper - range.tickLower, spacing, minWidth, maxWidth);
}

/** "Narrower" and "Wider": two spacings less or more, around the same middle, inside the rules. */
export function resize(
  range: { tickLower: number; tickUpper: number },
  direction: -1 | 1,
  spacing: number,
  minWidth: number,
  maxWidth: number,
) {
  const s = spacing > 0 ? spacing : 60;
  const width = range.tickUpper - range.tickLower + direction * 2 * s;
  const middle = (range.tickLower + range.tickUpper) / 2;
  return clampCenteredRange(middle, width, s, minWidth, maxWidth);
}

/**
 * LETH in USD at a tick, anchored to its USD price at the price now. The pool quotes token 1
 * (LETH) per token 0 (LUSD), so LETH gets cheaper as the tick rises: 1.0001^(anchor - tick).
 */
export function lethUsdAtTick(tick: number, anchorTick: number | null, usdNow: number | null) {
  if (usdNow === null || anchorTick === null) return null;
  const value = usdNow * 1.0001 ** (anchorTick - tick);
  return Number.isFinite(value) ? value : null;
}

/** A coordinate of the drawing as a CSS percentage of the box, for the HTML overlay. */
export function pct(value: number, total: number): string {
  return `${Math.round((value / total) * 1e6) / 1e4}%`;
}
