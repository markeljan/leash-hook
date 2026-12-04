import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './cn';

export type TrendDirection = 'up' | 'down' | 'flat';
export type ValueTone = 'ink' | 'cobalt' | 'positive' | 'negative' | 'muted';

const TONE_TEXT: Record<ValueTone, string> = {
  ink: 'text-ink',
  cobalt: 'text-cobalt',
  positive: 'text-positive',
  negative: 'text-negative',
  muted: 'text-ink-2',
};

const TREND_TONE: Record<TrendDirection, string> = {
  up: 'text-positive',
  down: 'text-negative',
  flat: 'text-ink-2',
};

export interface TrendIconProps {
  direction: TrendDirection;
  /** Pixel size. Default 16. */
  size?: number;
  /** Default 2.6 (2.4 at 16px next to body text). */
  strokeWidth?: number;
  className?: string;
}

/** The arrow of a gain (up-right), a loss (down-right) or no change (dash). Decorative: the signed number says it too. */
export function TrendIcon({ direction, size = 16, strokeWidth = 2.6, className }: TrendIconProps) {
  const Icon = direction === 'up' ? ArrowUpRight : direction === 'down' ? ArrowDownRight : Minus;
  return (
    <Icon
      size={size}
      strokeWidth={strokeWidth}
      aria-hidden="true"
      className={cn('flex-none', className)}
    />
  );
}

/** Direction from a signed number (bigint or number): above zero up, below zero down, zero flat. */
export function trendOf(value: number | bigint): TrendDirection {
  if (value > 0) return 'up';
  if (value < 0) return 'down';
  return 'flat';
}

export interface TrendProps {
  direction: TrendDirection;
  /** The signed text, a signed percentage followed by "vs doing nothing". Always include the sign. */
  children: ReactNode;
  /** md: 15px with a 16px arrow (strategy cards). sm: 13/18 with a 14px arrow (tile sub-lines, list rows). */
  size?: 'md' | 'sm';
  /** Hide the arrow for a flat value where the design shows text only. Default true. */
  icon?: boolean;
  className?: string;
}

/** A gain or a loss: arrow, sign and colour together, never colour alone. */
export function Trend({ direction, children, size = 'md', icon = true, className }: TrendProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center font-semibold tabular-nums',
        size === 'md' ? 'gap-1.5 text-body' : 'gap-1 text-caption',
        TREND_TONE[direction],
        className,
      )}
    >
      {icon ? (
        <TrendIcon
          direction={direction}
          size={size === 'md' ? 16 : 14}
          strokeWidth={size === 'md' ? 2.4 : 2.6}
        />
      ) : null}
      {children}
    </span>
  );
}

export interface FigureProps {
  /** The number, already formatted. */
  value: ReactNode;
  /** Unit after the value in ink-3 ("LETH", "/ 512"). */
  unit?: ReactNode;
  /** lg: Space Grotesk 28/34. md: Space Grotesk 22/28. */
  size?: 'lg' | 'md';
  tone?: ValueTone;
  /** Arrow before the value, in the value's colour. Set the tone to match (positive / negative). */
  trend?: TrendDirection;
  className?: string;
}

/** A big tabular figure with an optional unit and trend arrow. */
export function Figure({ value, unit, size = 'lg', tone = 'ink', trend, className }: FigureProps) {
  return (
    <span
      className={cn(
        'font-display tabular-nums',
        size === 'lg' ? 'text-figure' : 'text-figure-sm',
        trend ? 'inline-flex items-center gap-1.5' : undefined,
        TONE_TEXT[tone],
        className,
      )}
    >
      {trend ? <TrendIcon direction={trend} size={size === 'lg' ? 20 : 16} /> : null}
      {unit === undefined || unit === null ? (
        value
      ) : (
        <span>
          {value}{' '}
          {/*
            The unit keeps the figure's own 34px line, as on every artboard that draws one: the
            two fonts then share a baseline but not a centre, which makes the row 39px tall. That
            is why a large tile with a unit is 115px and one without is 110px.
            `leading-8.5` sets --tw-leading, so it wins over the 22px of `text-body` whichever of
            the two rules comes last in the stylesheet (`leading-[inherit]` did not).
          */}
          <span
            className={cn(
              'font-medium text-ink-3',
              size === 'lg' ? 'text-body leading-8.5' : undefined,
            )}
          >
            {unit}
          </span>
        </span>
      )}
    </span>
  );
}

export interface StatTileProps {
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  /** Line under the value, 13/18 ink-2. Pass a <Trend size="sm"> for a signed change. */
  sub?: ReactNode;
  /** lg: 28/34 figure (Overview, Compare). md: 22/28 figure (Positions, Testnet). */
  size?: 'lg' | 'md';
  tone?: ValueTone;
  trend?: TrendDirection;
  /** A button at the right. Turns the tile into a row (author fee tiles). */
  action?: ReactNode;
  /** compact: 14px 16px padding, a 2px gap and the label on a 22px line (the 80px balance tiles on Testnet tools). */
  density?: 'default' | 'compact';
  /**
   * Keep the sub line on one line. It may then use 12px of the tile's right padding, and anything
   * longer than that ends in an ellipsis instead of leaving the tile. For a short fixed phrase
   * that would otherwise wrap by a few pixels. Default false: the sub line wraps.
   */
  subNoWrap?: boolean;
  className?: string;
}

/** A labelled figure on a ground tile. */
export function StatTile({
  label,
  value,
  unit,
  sub,
  size = 'lg',
  tone = 'ink',
  trend,
  action,
  density = 'default',
  subNoWrap = false,
  className,
}: StatTileProps) {
  const hasAction = action !== undefined && action !== null;
  const compact = density === 'compact' && !hasAction;
  const text = (
    <>
      <span className={cn('text-caption text-ink-3', compact && 'leading-5.5')}>{label}</span>
      <Figure value={value} unit={unit} size={size} tone={tone} trend={trend} />
      {sub === undefined || sub === null ? null : (
        <span
          className={cn(
            'text-caption text-ink-2',
            subNoWrap && 'truncate',
            // Next to an action the text column ends at the gap, so there is no padding to use.
            subNoWrap && !hasAction && '-mr-3',
          )}
        >
          {sub}
        </span>
      )}
    </>
  );
  if (hasAction) {
    return (
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-3 rounded-tile bg-ground px-5 py-4',
          className,
        )}
      >
        <div className="flex min-w-0 flex-col gap-0.5">{text}</div>
        {action}
      </div>
    );
  }
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col rounded-tile bg-ground',
        compact ? 'gap-0.5 px-4 py-3.5' : 'gap-1 p-4',
        className,
      )}
    >
      {text}
    </div>
  );
}
