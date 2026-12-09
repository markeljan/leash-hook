/**
 * Layout of the guardrails diagram, as plain functions. Everything is drawn on one horizontal
 * tick scale centred on the middle of your range, so the bands of every rule can be compared:
 *
 *   width   the narrowest and widest range allowed, nested, with your range outlined
 *   drift   your range and how far one move may carry it either way
 *   twap    the window around the average price that the price must stay inside for a move
 *   moves   one dot per move allowed in a UTC day
 *   deploy  the share of the position that has to stay working, as a fill
 */
import type { GuardrailPreset, GuardrailsConfig } from '../../../lib/guardrails';
import { GUARDRAIL_PRESETS } from '../../../lib/guardrails';

export type RailPart = 'width' | 'drift' | 'twap' | 'moves' | 'deploy';

export interface DiagramInput {
  rails: GuardrailsConfig;
  tickLower: number;
  tickUpper: number;
  /** Price now and the average price, as offsets are drawn from them. Null: not known. */
  price: number | null;
  twapTick: number | null;
}

/** A band on the scale, in percent of the strip (0 left, 100 right), already clamped. */
export interface Span {
  left: number;
  width: number;
}

export interface DiagramLayout {
  /** Half the scale, in ticks. */
  halfSpan: number;
  widest: Span;
  narrowest: Span;
  range: Span;
  drift: Span;
  /** Null when the average-price rule is off (0). */
  twapWindow: Span | null;
  /** Where the average and the price are, in percent; null when unknown or off the scale. */
  twapAt: number | null;
  priceAt: number | null;
  /** Dots to draw and how many more there are. */
  dots: number;
  moreDots: number;
  /** 0..100. */
  deployed: number;
}

/** Most dots drawn for moves per day; the rest are a "+N". */
export const MAX_DOTS = 12;
/** The scale grows in steps of this many ticks, so small edits do not rescale it. */
const SCALE_STEP = 300;

/**
 * Half the ticks a drawing must show. With `part`, only what that strip draws (each row of the
 * step has its own scale, so a narrow band is not lost next to a wide drift); without it, all.
 * Rounded up in steps, so small edits do not rescale it.
 */
export function neededHalfSpan(input: DiagramInput, part?: RailPart): number {
  const middle = (input.tickLower + input.tickUpper) / 2;
  const half = Math.abs(input.tickUpper - input.tickLower) / 2;
  const { rails } = input;
  const priceOff = input.price === null ? 0 : Math.abs(input.price - middle);
  const twapNeed =
    input.twapTick === null
      ? rails.maxTwapDeviation
      : Math.abs(input.twapTick - middle) + rails.maxTwapDeviation;
  const width = Math.max(rails.maxWidth / 2, rails.minWidth / 2, half, priceOff);
  const drift = half + rails.maxDrift;
  const twap = Math.max(twapNeed, half, priceOff);
  const need =
    part === 'width'
      ? width
      : part === 'drift'
        ? drift
        : part === 'twap'
          ? twap
          : part === undefined
            ? Math.max(width, drift, twap)
            : 0;
  return Math.max(SCALE_STEP, Math.ceil((need * 1.1) / SCALE_STEP) * SCALE_STEP);
}

/** One scale for every preset (per part), so their thumbnails compare by size. */
export function presetHalfSpan(
  presets: readonly GuardrailPreset[] = GUARDRAIL_PRESETS,
  part?: RailPart,
): number {
  return Math.max(
    ...presets.map((preset) =>
      neededHalfSpan(
        {
          rails: preset.rails,
          tickLower: preset.tickLower,
          tickUpper: preset.tickUpper,
          price: null,
          twapTick: null,
        },
        part,
      ),
    ),
  );
}

export const DRAWN_PARTS: readonly RailPart[] = ['width', 'drift', 'twap', 'moves', 'deploy'];

/** The scale of each part for the preset thumbnails. */
export function presetSpans(
  presets: readonly GuardrailPreset[] = GUARDRAIL_PRESETS,
): Record<RailPart, number> {
  return Object.fromEntries(
    DRAWN_PARTS.map((part) => [part, presetHalfSpan(presets, part)]),
  ) as Record<RailPart, number>;
}

function span(from: number, to: number, middle: number, halfSpan: number): Span {
  const at = (tick: number) => Math.min(100, Math.max(0, 50 + ((tick - middle) / halfSpan) * 50));
  const left = at(Math.min(from, to));
  return { left, width: Math.max(0, at(Math.max(from, to)) - left) };
}

function point(tick: number | null, middle: number, halfSpan: number): number | null {
  if (tick === null) return null;
  const at = 50 + ((tick - middle) / halfSpan) * 50;
  return at < 0 || at > 100 ? null : at;
}

/** Everything the diagram draws. `halfSpan` defaults to what these rules need. */
export function layoutDiagram(
  input: DiagramInput,
  halfSpan = neededHalfSpan(input),
): DiagramLayout {
  const { rails } = input;
  const lower = Math.min(input.tickLower, input.tickUpper);
  const upper = Math.max(input.tickLower, input.tickUpper);
  const middle = (lower + upper) / 2;
  const moves = Math.max(0, Math.floor(rails.maxMovesPerDay));
  const twapCenter = input.twapTick ?? middle;
  return {
    halfSpan,
    widest: span(middle - rails.maxWidth / 2, middle + rails.maxWidth / 2, middle, halfSpan),
    narrowest: span(middle - rails.minWidth / 2, middle + rails.minWidth / 2, middle, halfSpan),
    range: span(lower, upper, middle, halfSpan),
    drift: span(lower - rails.maxDrift, upper + rails.maxDrift, middle, halfSpan),
    twapWindow:
      rails.maxTwapDeviation > 0
        ? span(
            twapCenter - rails.maxTwapDeviation,
            twapCenter + rails.maxTwapDeviation,
            middle,
            halfSpan,
          )
        : null,
    twapAt: point(input.twapTick ?? (rails.maxTwapDeviation > 0 ? middle : null), middle, halfSpan),
    priceAt: point(input.price, middle, halfSpan),
    dots: Math.min(MAX_DOTS, moves),
    moreDots: Math.max(0, moves - MAX_DOTS),
    deployed: Math.min(100, Math.max(0, rails.minDeployedBps / 100)),
  };
}

function grouped(value: number): string {
  return value.toLocaleString('en-US');
}

/** The accessible sentence of each part. */
export function describePart(part: RailPart, input: DiagramInput): string {
  const { rails } = input;
  const width = Math.abs(input.tickUpper - input.tickLower);
  switch (part) {
    case 'width':
      return `Width allowed ${grouped(rails.minWidth)} to ${grouped(rails.maxWidth)} ticks; your range is ${grouped(width)}.`;
    case 'drift':
      return `One move can shift the range up to ${grouped(rails.maxDrift)} ticks either way.`;
    case 'twap':
      return rails.maxTwapDeviation === 0
        ? 'Average price check off.'
        : `Moves only while the price is within ${grouped(rails.maxTwapDeviation)} ticks of the average.`;
    case 'moves':
      return rails.maxMovesPerDay === 0
        ? 'Moves paused.'
        : `Up to ${grouped(rails.maxMovesPerDay)} moves per UTC day.`;
    case 'deploy':
      return `At least ${rails.minDeployedBps / 100}% stays working.`;
  }
}

/** The bands as CSS for an absolutely placed element. */
export function spanStyle(s: Span): { left: string; width: string } {
  return { left: `${round(s.left)}%`, width: `${round(s.width)}%` };
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
