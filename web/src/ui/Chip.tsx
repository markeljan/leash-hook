import type { ReactNode } from 'react';
import { cn } from './cn';

export type ChipTone =
  | 'lime'
  | 'lime-flat'
  | 'info'
  | 'outline'
  | 'neutral'
  | 'neutral-strong'
  | 'positive'
  | 'warning'
  | 'negative'
  | 'ink'
  | 'on-ink'
  | 'rule'
  | 'surface';

export type ChipSize = 'xs' | 'sm' | 'md' | 'lg-tight' | 'lg';
export type ChipWeight = 'normal' | 'medium' | 'semibold' | 'bold';

export interface ChipStyleOptions {
  /** Default 'neutral'. */
  tone?: ChipTone;
  /**
   * xs: tag inside another control, sm 24px, md 28px (default), lg 32px.
   * lg-tight: the 14px text of lg in a 30px box with 12px side padding ("Price now" on Testnet tools).
   */
  size?: ChipSize;
  /** Default 'semibold' ('normal' for `rule`, 'medium' for `on-ink`). */
  weight?: ChipWeight;
  /** For a chip that is a link: adds the hover fill and stretches the hit area to at least 44px tall. */
  interactive?: boolean;
}

const TONE: Record<ChipTone, string> = {
  lime: 'border-edge border-ink bg-lime text-ink',
  'lime-flat': 'bg-lime text-ink',
  info: 'bg-cobalt-soft text-cobalt',
  outline: 'border border-line-strong text-ink-2',
  neutral: 'bg-ground text-ink-2',
  'neutral-strong': 'bg-ground text-ink',
  positive: 'bg-positive-soft text-positive',
  warning: 'bg-warning-soft text-warning',
  negative: 'bg-negative-soft text-negative',
  ink: 'bg-ink text-white',
  'on-ink': 'border border-lime text-lime',
  rule: 'border border-line text-ink',
  surface: 'border border-line-strong bg-surface text-ink-2',
};

const SIZE: Record<ChipSize, string> = {
  xs: 'gap-1 px-2 py-px text-micro',
  sm: 'min-h-6 gap-1.5 px-2.5 py-0.5 text-micro',
  md: 'min-h-7 gap-1.5 px-3 py-0.5 text-caption',
  'lg-tight': 'min-h-7.5 gap-1.5 px-3 py-0.5 text-sm',
  lg: 'min-h-8 gap-2 px-3.5 py-0.5 text-sm',
};

/** The guardrail chips: 32px tall, 13px, regular weight. */
const RULE_SIZE = 'min-h-8 gap-1.5 px-2.5 py-0.5 text-caption';

const WEIGHT: Record<ChipWeight, string> = {
  normal: 'font-normal',
  medium: 'font-medium',
  semibold: 'font-semibold',
  bold: 'font-bold',
};

function defaultWeight(tone: ChipTone): ChipWeight {
  if (tone === 'rule') return 'normal';
  if (tone === 'on-ink') return 'medium';
  return 'semibold';
}

/** The class string of a chip, for a router `<Link>` that has to look like one. */
export function chipClass({
  tone = 'neutral',
  size = 'md',
  weight,
  interactive = false,
}: ChipStyleOptions = {}): string {
  return cn(
    'inline-flex items-center rounded-full no-underline',
    tone === 'rule' ? RULE_SIZE : SIZE[size],
    TONE[tone],
    WEIGHT[weight ?? defaultWeight(tone)],
    // A link chip keeps its drawn height; the pseudo-element stretches the hit area to 44px or more.
    interactive && 'before:-inset-y-2.5 relative before:absolute before:inset-x-0',
    interactive && (tone === 'ink' ? 'hover:bg-ink-2' : 'hover:bg-sunken'),
  );
}

export interface ChipProps extends ChipStyleOptions {
  /** A 7px dot in the text colour, before the label (status chips). */
  dot?: boolean;
  /** Colour of the dot when it differs from the text ('lime' on the ink chip "Live · selected"). */
  dotTone?: 'current' | 'lime';
  /** A 14 to 16px icon before the label (aria-hidden). */
  icon?: ReactNode;
  /** Renders the chip as a link. */
  href?: string;
  /** For `href`: open in a new tab with rel="noreferrer". */
  external?: boolean;
  /**
   * For `external`: the words assistive tech hears after the label, in brackets. Default
   * "opens in a new tab". Pass other words ("opens the block explorer in a new tab"), or `false`
   * when the children already say it.
   */
  externalHint?: string | false;
  className?: string;
  children: ReactNode;
}

/** Chip (also exported as Badge). Status tones always carry a dot, an icon or words, never colour alone. */
export function Chip({
  tone = 'neutral',
  size = 'md',
  weight,
  dot = false,
  dotTone = 'current',
  icon,
  href,
  external = false,
  externalHint = 'opens in a new tab',
  className,
  children,
}: ChipProps) {
  const classes = cn(chipClass({ tone, size, weight, interactive: href !== undefined }), className);
  const content = (
    <>
      {dot ? (
        <span
          aria-hidden="true"
          className={cn(
            'size-1.75 flex-none rounded-full',
            dotTone === 'lime' ? 'bg-lime' : 'bg-current',
          )}
        />
      ) : null}
      {icon}
      {children}
    </>
  );
  if (href !== undefined) {
    return (
      <a
        href={href}
        className={classes}
        target={external ? '_blank' : undefined}
        rel={external ? 'noreferrer' : undefined}
      >
        {content}
        {external && externalHint ? <span className="sr-only"> ({externalHint})</span> : null}
      </a>
    );
  }
  return <span className={classes}>{content}</span>;
}

/** Alias of Chip. */
export const Badge = Chip;
