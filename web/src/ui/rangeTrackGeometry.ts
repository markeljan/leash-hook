/**
 * Pure geometry for RangeTrack: tick domain, band and marker positions in percent, and label
 * placement that never lets two labels overlap. No DOM access here, so it is unit-tested directly.
 */

export interface TickRange {
  lower: number;
  upper: number;
}

export interface RangeTrackInput {
  /** The live range (lime band). */
  range: TickRange;
  /** The benchmark range (dashed). */
  benchmark?: TickRange | null;
  /** A proposed move (dashed outline). */
  proposed?: TickRange | null;
  /** The current price tick. */
  price?: number | null;
  /** Fixed domain. When omitted it is derived from the bands and the price. */
  domain?: { min: number; max: number } | null;
}

export interface BandGeometry {
  /** Left edge, 0..100. */
  left: number;
  /** Width, 0..100. */
  width: number;
}

export interface MarkerGeometry {
  /** Position 0..100. Clamped to the track when the price is off the scale. */
  left: number;
  /** Set when the price lies outside the domain: the marker is replaced by an arrow at that edge. */
  offscale: 'below' | 'above' | null;
}

export interface RangeTrackGeometry {
  domain: { min: number; max: number };
  range: BandGeometry;
  benchmark: BandGeometry | null;
  /**
   * Set when the live range covers the benchmark band (it lies inside the range, or sticks out by
   * less than BENCHMARK_SLIVER on either side): where the benchmark sits inside the range band, in
   * percent of that band. Drawn under the range it could not be seen, so the track draws its
   * outline on top instead. Null when there is no benchmark or part of it shows beside the range.
   */
  benchmarkInside: BandGeometry | null;
  proposed: BandGeometry | null;
  price: MarkerGeometry | null;
}

/** How far outside the bands (in multiples of their total span) a price may sit before it is drawn off-scale. */
const PRICE_REACH = 1.5;

/** A benchmark that sticks out of the live range by less than this (percent of the track) counts as covered. */
export const BENCHMARK_SLIVER = 1.5;

function normalise(range: TickRange): TickRange {
  return range.lower <= range.upper ? range : { lower: range.upper, upper: range.lower };
}

function isUsable(range: TickRange | null | undefined): range is TickRange {
  return (
    range !== null &&
    range !== undefined &&
    Number.isFinite(range.lower) &&
    Number.isFinite(range.upper)
  );
}

function clampPercent(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

/** Position of a tick on the track, 0..100, clamped. */
export function tickToPercent(tick: number, domain: { min: number; max: number }): number {
  const span = domain.max - domain.min;
  if (!(span > 0)) return 50;
  return clampPercent(((tick - domain.min) / span) * 100);
}

function band(range: TickRange, domain: { min: number; max: number }): BandGeometry {
  const left = tickToPercent(range.lower, domain);
  const right = tickToPercent(range.upper, domain);
  return { left, width: Math.max(0, right - left) };
}

/** Where `inner` sits inside `outer`, in percent of `outer`; null unless `outer` covers it. */
function bandInside(inner: BandGeometry, outer: BandGeometry): BandGeometry | null {
  const outerRight = outer.left + outer.width;
  const innerRight = inner.left + inner.width;
  if (inner.left < outer.left - BENCHMARK_SLIVER || innerRight > outerRight + BENCHMARK_SLIVER) {
    return null;
  }
  if (!(outer.width > 0)) return { left: 0, width: 100 };
  const left = clampPercent(((inner.left - outer.left) / outer.width) * 100);
  const right = clampPercent(((innerRight - outer.left) / outer.width) * 100);
  return { left, width: Math.max(0, right - left) };
}

/**
 * Domain rule: take the outer edges of every band, include the price when it is within
 * PRICE_REACH spans of them, then pad each side by half the width of the widest band
 * (a range of −120..+120 alone therefore sits at 25%..75%, as on the Deposit artboard).
 */
export function computeRangeTrack(input: RangeTrackInput): RangeTrackGeometry {
  const range = normalise(isUsable(input.range) ? input.range : { lower: 0, upper: 0 });
  const benchmark = isUsable(input.benchmark) ? normalise(input.benchmark) : null;
  const proposed = isUsable(input.proposed) ? normalise(input.proposed) : null;
  const price =
    input.price !== null && input.price !== undefined && Number.isFinite(input.price)
      ? input.price
      : null;

  const bands = [range, benchmark, proposed].filter((b): b is TickRange => b !== null);
  let lo = Math.min(...bands.map((b) => b.lower));
  let hi = Math.max(...bands.map((b) => b.upper));
  const widest = Math.max(...bands.map((b) => b.upper - b.lower));

  let domain: { min: number; max: number };
  const fixed = input.domain;
  if (fixed && Number.isFinite(fixed.min) && Number.isFinite(fixed.max) && fixed.max > fixed.min) {
    domain = { min: fixed.min, max: fixed.max };
  } else {
    const span = Math.max(hi - lo, 1);
    if (price !== null && price >= lo - span * PRICE_REACH && price <= hi + span * PRICE_REACH) {
      lo = Math.min(lo, price);
      hi = Math.max(hi, price);
    }
    const pad = Math.max(widest / 2, (hi - lo) * 0.1, 1);
    domain = { min: lo - pad, max: hi + pad };
  }

  let marker: MarkerGeometry | null = null;
  if (price !== null) {
    const offscale = price < domain.min ? 'below' : price > domain.max ? 'above' : null;
    marker = { left: tickToPercent(price, domain), offscale };
  }

  const rangeBand = band(range, domain);
  const benchmarkBand = benchmark ? band(benchmark, domain) : null;

  return {
    domain,
    range: rangeBand,
    benchmark: benchmarkBand,
    benchmarkInside: benchmarkBand ? bandInside(benchmarkBand, rangeBand) : null,
    proposed: proposed ? band(proposed, domain) : null,
    price: marker,
  };
}

export interface LabelRequest {
  id: string;
  /** Anchor on the track, 0..100. */
  anchor: number;
  /** Rendered width in px. */
  width: number;
  /** 'start': the label begins at the anchor. 'end': it ends there. 'center': centred on it. */
  align: 'start' | 'end' | 'center';
  /** Gap between the anchor and the label in px (8 for the price label, which sits beside the marker). */
  offset?: number;
  /** Labels in different rows never collide. */
  row: 'top' | 'bottom';
  /** Lower numbers are placed first and win. */
  priority: number;
  /** May the label flip to the other side of its anchor? Default true. */
  canFlip?: boolean;
}

export interface LabelPlacement {
  id: string;
  /** Left edge in px from the left of the track. */
  left: number;
  /** False when no free spot was found: the label is dropped (the aria-label still says it). */
  visible: boolean;
}

/** Minimum clear space between two labels in the same row, px. */
export const LABEL_GAP = 8;

/** Where the label would start on the given side of its anchor, before it is kept inside the track. */
function rawLeft(label: LabelRequest, align: 'start' | 'end' | 'center', trackWidth: number) {
  const x = (label.anchor / 100) * trackWidth;
  const offset = label.offset ?? 0;
  if (align === 'start') return x + offset;
  if (align === 'end') return x - offset - label.width;
  return x - label.width / 2;
}

function fits(label: LabelRequest, align: 'start' | 'end' | 'center', trackWidth: number) {
  const left = rawLeft(label, align, trackWidth);
  return left >= 0 && left + label.width <= trackWidth;
}

function intervalFor(
  label: LabelRequest,
  align: 'start' | 'end' | 'center',
  trackWidth: number,
): [number, number] {
  // Keep the label inside the track.
  const left = Math.min(
    Math.max(0, rawLeft(label, align, trackWidth)),
    Math.max(0, trackWidth - label.width),
  );
  return [left, left + label.width];
}

function overlaps(a: [number, number], b: [number, number]): boolean {
  return a[0] < b[1] + LABEL_GAP && b[0] < a[1] + LABEL_GAP;
}

/**
 * Places labels along the track. Each label tries its preferred side of its anchor (or the other
 * side first, when its own side runs off the track), then the remaining side, then the nearest
 * free spot beside what is already placed. A label that still does not fit
 * is hidden rather than drawn on top of another.
 */
export function layoutRangeLabels(
  labels: readonly LabelRequest[],
  trackWidth: number,
): LabelPlacement[] {
  const placed: { row: 'top' | 'bottom'; interval: [number, number] }[] = [];
  const result = new Map<string, LabelPlacement>();
  const order = labels
    .map((label, index) => ({ label, index }))
    .sort((a, b) => a.label.priority - b.label.priority || a.index - b.index);

  for (const { label } of order) {
    if (!(trackWidth > 0) || label.width > trackWidth) {
      result.set(label.id, { id: label.id, left: 0, visible: false });
      continue;
    }
    const sameRow = placed.filter((p) => p.row === label.row).map((p) => p.interval);
    const isFree = (interval: [number, number]) =>
      sameRow.every((other) => !overlaps(interval, other));

    const preferred = intervalFor(label, label.align, trackWidth);
    const candidates: [number, number][] = [preferred];
    if (label.canFlip !== false && label.align !== 'center') {
      const other = label.align === 'start' ? 'end' : 'start';
      const flipped = intervalFor(label, other, trackWidth);
      // A label that would run off the end of the track reads better on the other side of its
      // anchor than pushed back over it.
      if (!fits(label, label.align, trackWidth) && fits(label, other, trackWidth)) {
        candidates.unshift(flipped);
      } else {
        candidates.push(flipped);
      }
    }
    // Nearest free spots: just after or just before each label already in the row.
    const nudges: [number, number][] = [];
    for (const other of sameRow) {
      const after = other[1] + LABEL_GAP;
      if (after + label.width <= trackWidth) nudges.push([after, after + label.width]);
      const before = other[0] - LABEL_GAP - label.width;
      if (before >= 0) nudges.push([before, before + label.width]);
    }
    nudges.sort((a, b) => Math.abs(a[0] - preferred[0]) - Math.abs(b[0] - preferred[0]));
    // A nudged label must stay near its anchor, or it would describe the wrong place.
    const anchorX = (label.anchor / 100) * trackWidth;
    const reach = (label.offset ?? 0) + LABEL_GAP * 3;
    for (const nudge of nudges) {
      const nearest =
        anchorX < nudge[0] ? nudge[0] - anchorX : anchorX > nudge[1] ? anchorX - nudge[1] : 0;
      if (nearest <= reach) candidates.push(nudge);
    }

    const spot = candidates.find(isFree);
    if (spot) {
      placed.push({ row: label.row, interval: spot });
      result.set(label.id, { id: label.id, left: spot[0], visible: true });
    } else {
      result.set(label.id, { id: label.id, left: preferred[0], visible: false });
    }
  }

  return labels.map((label) => result.get(label.id) as LabelPlacement);
}

/** A width guess for a 12px Inter label, used until the browser has measured the real one. */
export function estimateLabelWidth(text: string, strong = false): number {
  let width = 0;
  for (const char of text) {
    if (char === ' ') width += 3.4;
    else if (/[0-9+−\-=~]/.test(char)) width += 7.6;
    else if (/[A-Z]/.test(char)) width += 8.2;
    else if (/[.,:;'|!]/.test(char) || char === '·') width += 3.6;
    else width += 6.9;
  }
  return Math.ceil(width * (strong ? 1.06 : 1));
}
