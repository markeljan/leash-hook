import type { ReactNode } from 'react';
import { cn } from './cn';

export interface PageHeaderProps {
  /** The page title, rendered as the page's h1. */
  title: ReactNode;
  /** The intro paragraph, 17/26 ink-2. */
  intro?: ReactNode;
  /** Width of the text block in px. Default 760. */
  maxWidth?: 640 | 720 | 760;
  /** Right-hand slot, bottom aligned: a chip or a small form. Wraps under the text when there is no room. */
  aside?: ReactNode;
  className?: string;
}

const INTRO_WIDTH: Record<NonNullable<PageHeaderProps['maxWidth']>, string> = {
  640: 'max-w-intro-sm',
  720: 'max-w-intro-md',
  760: 'max-w-intro',
};

/** Title and intro of a page, with an optional right-hand slot. */
export function PageHeader({ title, intro, maxWidth = 760, aside, className }: PageHeaderProps) {
  const text = (
    <div className={cn('flex min-w-0 flex-col gap-2', INTRO_WIDTH[maxWidth])}>
      <h1 className="font-display text-figure sm:text-page">{title}</h1>
      {intro === undefined || intro === null ? null : (
        <p className="text-pretty text-ink-2 text-lead">{intro}</p>
      )}
    </div>
  );
  if (aside === undefined || aside === null) {
    return className ? <div className={className}>{text}</div> : text;
  }
  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-x-8 gap-y-4', className)}>
      {text}
      {aside}
    </div>
  );
}

export interface SplitProps {
  className?: string;
  children: ReactNode;
}

/** Two columns that wrap into one: put a SplitMain and a SplitSide inside, in reading order. */
export function Split({ className, children }: SplitProps) {
  return <div className={cn('flex flex-wrap items-start gap-6', className)}>{children}</div>;
}

export interface SplitMainProps {
  className?: string;
  children: ReactNode;
}

/** The wide column: takes all the room the side column leaves, never narrower than 560px before wrapping. */
export function SplitMain({ className, children }: SplitMainProps) {
  return <div className={cn('min-w-0 flex-[999_1_560px]', className)}>{children}</div>;
}

export interface SplitSideProps {
  /** Preferred width in px: 340 (Overview), 360 (Open a position, Testnet tools), 380 (Compare). Default 360. */
  basis?: 340 | 360 | 380;
  className?: string;
  children: ReactNode;
}

const SIDE_BASIS: Record<NonNullable<SplitSideProps['basis']>, string> = {
  340: 'flex-[1_1_340px]',
  360: 'flex-[1_1_360px]',
  380: 'flex-[1_1_380px]',
};

/** The narrow column. */
export function SplitSide({ basis = 360, className, children }: SplitSideProps) {
  return <div className={cn('min-w-0', SIDE_BASIS[basis], className)}>{children}</div>;
}

export interface EmptyStateProps {
  /** A spot illustration from src/art (decorative, 190px wide). */
  art?: ReactNode;
  title: ReactNode;
  /** One or two sentences that name the way out. */
  children?: ReactNode;
  /** Centred buttons: the main way out first. */
  actions?: ReactNode;
  /** Heading level of the title. Default 2. */
  level?: 2 | 3;
  className?: string;
}

/** A dead end that names the way out: art, title, one line, actions. */
export function EmptyState({
  art,
  title,
  children,
  actions,
  level = 2,
  className,
}: EmptyStateProps) {
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <div className={cn('flex flex-col items-center gap-3.5 text-center', className)}>
      {art === undefined || art === null ? null : <div className="w-47.5 max-w-full">{art}</div>}
      <div className="flex flex-col gap-1">
        <Heading className="font-display text-title-sm">{title}</Heading>
        {children === undefined || children === null ? null : (
          <p className="text-pretty text-ink-2 text-sm">{children}</p>
        )}
      </div>
      {actions === undefined || actions === null ? null : (
        <div className="flex flex-wrap justify-center gap-2">{actions}</div>
      )}
    </div>
  );
}
