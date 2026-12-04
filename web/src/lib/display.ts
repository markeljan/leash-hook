import { formatUnits } from 'viem';
import { tickToPrice } from './format';

/**
 * Display formatters of the redesign. The functions in lib/format.ts keep the old UI's exact
 * output (golden vectors pin them) and are still right for input values; these are for text
 * on screen, where the design uses a real minus sign, "a to b" ranges and fixed decimals.
 */

/** U+2212, the minus sign the design uses in every figure. */
export const MINUS = '−';

/** Replace a leading hyphen-minus with a real minus sign: "-0.42%" becomes "−0.42%". */
export function typographicMinus(text: string): string {
  return text.startsWith('-') ? `${MINUS}${text.slice(1)}` : text;
}

/** A tick for display: "+120", "0", "−120". Keep `formatTick` (hyphen) for input values. */
export function displayTick(tick: number): string {
  if (tick > 0) return `+${tick}`;
  if (tick < 0) return `${MINUS}${Math.abs(tick)}`;
  return '0';
}

/** A tick range for display: "+60 to +300". */
export function displayTickRange(lower: number, upper: number): string {
  return `${displayTick(lower)} to ${displayTick(upper)}`;
}

/**
 * The price at a tick (token1 per token0, raw 1.0001^tick): 2 decimals from 100 up, 4 decimals
 * from 0.1 up (the design's precision), 6 decimals below that. "—" when it is not a number.
 */
export function displayTickPrice(tick: number): string {
  const price = tickToPrice(tick);
  if (!Number.isFinite(price)) return '—';
  if (price >= 100) return price.toLocaleString('en-US', fixedDigits(2));
  if (price >= 0.1) return price.toFixed(4);
  return price.toFixed(6);
}

function fixedDigits(digits: number): Intl.NumberFormatOptions {
  return { minimumFractionDigits: digits, maximumFractionDigits: digits };
}

export interface DisplayAmountOptions {
  /** Token decimals. Default 18 (both demo tokens and ETH). */
  decimals?: number;
  /** Digits after the point, 0 to 6. Default 4. */
  digits?: number;
  /** Always print `digits` decimals ("20.0000"). Default true. False trims trailing zeros. */
  fixed?: boolean;
}

/**
 * A token amount for display: en-US grouping, fixed decimals by default ("1,000.00",
 * "0.000000"). A non-zero amount too small to show prints as "<0.0001", as before.
 */
export function displayTokenAmount(value: bigint, options: DisplayAmountOptions = {}): string {
  const decimals = options.decimals ?? 18;
  const digits = Math.max(0, Math.min(options.digits ?? 4, 6));
  const fixed = options.fixed ?? true;
  const raw = formatUnits(value, decimals);
  const num = Number(raw);
  if (!Number.isFinite(num)) return raw;
  const format: Intl.NumberFormatOptions = fixed
    ? fixedDigits(digits)
    : { minimumFractionDigits: 0, maximumFractionDigits: digits };
  if (num === 0) return (0).toLocaleString('en-US', format);
  const minDisplay = 10 ** -digits;
  if (Math.abs(num) < minDisplay) {
    return `${num < 0 ? MINUS : ''}<${minDisplay.toFixed(digits)}`;
  }
  return typographicMinus(num.toLocaleString('en-US', format));
}

/**
 * A gain or loss for display, always signed: "+0.00100", "−0.25000", and a bare "0" when it is
 * exactly zero (the design writes "0 LETH", not "+0").
 */
export function displaySignedTokenAmount(
  value: bigint,
  options: DisplayAmountOptions = {},
): string {
  if (value === BigInt(0)) return '0';
  const text = displayTokenAmount(value, { digits: 5, ...options });
  return text.startsWith(MINUS) ? text : `+${text}`;
}
