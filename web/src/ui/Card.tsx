import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export type CardVariant = 'default' | 'selected' | 'lime' | 'lime-soft' | 'hero' | 'note';
export type CardPadding = 'none' | 20 | 24 | 28 | 48;

export interface CardProps extends HTMLAttributes<HTMLElement> {
  /** Element to render. Default 'section'. */
  as?: 'section' | 'article' | 'aside' | 'div';
  /**
   * default: white, 1px line. selected: white, 1.5px ink. lime: lime fill, 1.5px ink.
   * lime-soft: lime-soft fill, 1.5px ink. hero: ink panel, radius 28. note: sunken, radius 16, no border.
   */
  variant?: CardVariant;
  /** Padding in px. Default 24 (48 for hero, 20 for note). 28 and 48 shrink on small screens. 'none' leaves it to className. */
  padding?: CardPadding;
}

const VARIANT: Record<CardVariant, string> = {
  default: 'rounded-card border border-line bg-surface',
  selected: 'rounded-card border-edge border-select bg-surface',
  lime: 'rounded-card border-edge border-ink bg-lime',
  'lime-soft': 'rounded-card border-edge border-select bg-lime-soft',
  hero: 'on-ink overflow-hidden rounded-hero bg-ink text-white',
  note: 'rounded-choice bg-sunken text-ink-2',
};

const PADDING: Record<CardPadding, string> = {
  none: '',
  20: 'p-5',
  24: 'p-5 sm:p-6',
  28: 'p-5 sm:p-7',
  48: 'p-6 md:p-12',
};

function defaultPadding(variant: CardVariant): CardPadding {
  if (variant === 'hero') return 48;
  if (variant === 'note') return 20;
  return 24;
}

/**
 * Card. It sets surface, edge, radius and padding only; lay the children out with className
 * (for example "flex flex-col gap-4").
 */
export function Card({
  as: Tag = 'section',
  variant = 'default',
  padding,
  className,
  ...rest
}: CardProps) {
  return (
    <Tag
      {...rest}
      className={cn(VARIANT[variant], PADDING[padding ?? defaultPadding(variant)], className)}
    />
  );
}

export interface CardHeaderProps {
  title: ReactNode;
  /** One line under the title, 14/20 ink-3. */
  description?: ReactNode;
  /** Heading level. Default 2. */
  level?: 2 | 3;
  /** lg: 24/30 (pool card, position cards). md: 22/28 section heading (default). sm: 18/24 small side cards. */
  size?: 'lg' | 'md' | 'sm';
  /** Right-hand slot: a chip, a link, a button. Wraps under the title on narrow screens. */
  aside?: ReactNode;
  /** Shown before the title: a StepBadge or a TokenPair. */
  lead?: ReactNode;
  /** id of the heading element, for aria-labelledby. */
  id?: string;
  /**
   * Widest the title and description may run, in px. A long description then wraps instead of
   * pushing `aside` onto its own line (Network settings holds this column to 600). Default: no limit.
   */
  maxWidth?: 520 | 600 | 640 | 720 | 760;
  /**
   * Where `aside` sits beside a title with a description: 'start' lines it up with the title
   * (Network settings), 'center' centres it on the whole block. Default 'center'.
   */
  asideAlign?: 'center' | 'start';
  className?: string;
}

const MAX_WIDTH: Record<NonNullable<CardHeaderProps['maxWidth']>, string> = {
  520: 'max-w-hero-copy',
  600: 'max-w-measure',
  640: 'max-w-intro-sm',
  720: 'max-w-intro-md',
  760: 'max-w-intro',
};

const HEADING_SIZE: Record<NonNullable<CardHeaderProps['size']>, string> = {
  lg: 'text-title-lg',
  md: 'text-title',
  sm: 'text-title-xs',
};

/** The heading block of a card or section: title, optional description, optional right-hand slot. */
export function CardHeader({
  title,
  description,
  level = 2,
  size = 'md',
  aside,
  lead,
  id,
  maxWidth,
  asideAlign = 'center',
  className,
}: CardHeaderProps) {
  const Heading = level === 2 ? 'h2' : 'h3';
  const limit = maxWidth === undefined ? undefined : MAX_WIDTH[maxWidth];
  const heading = (
    <Heading
      id={id}
      className={cn('font-display', HEADING_SIZE[size], description ? undefined : limit)}
    >
      {title}
    </Heading>
  );
  const text = description ? (
    <div className={cn('flex min-w-0 flex-col gap-1', limit)}>
      {heading}
      <p className="text-pretty text-ink-3 text-sm">{description}</p>
    </div>
  ) : (
    heading
  );
  const block = lead ? (
    <div className={cn('flex min-w-0 gap-3', description ? 'items-start' : 'items-center')}>
      {lead}
      {text}
    </div>
  ) : (
    text
  );
  if (aside === undefined || aside === null) {
    return className ? <div className={className}>{block}</div> : block;
  }
  return (
    <div
      className={cn(
        'flex flex-wrap justify-between gap-x-6 gap-y-2.5',
        asideAlign === 'start' ? 'items-start' : 'items-center',
        className,
      )}
    >
      {block}
      {aside}
    </div>
  );
}
