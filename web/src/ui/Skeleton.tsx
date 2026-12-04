import type { ReactNode } from 'react';
import { cn } from './cn';

export interface SkeletonProps {
  /** line: 16px text line. tile: 84px stat tile. panel: 96px block. Default 'line'. */
  shape?: 'line' | 'tile' | 'panel';
  /** Width in percent of the parent (lines are drawn at 70 and 45). Default 100. */
  width?: number;
  /**
   * Extra classes: grid placement, or a different height. A plain height class (`h-16`, `h-full`)
   * replaces the height of the shape; one behind a breakpoint (`sm:h-16`) is added to it.
   */
  className?: string;
}

type SkeletonShape = NonNullable<SkeletonProps['shape']>;

const RADIUS: Record<SkeletonShape, string> = {
  line: 'rounded-band',
  tile: 'rounded-tile',
  panel: 'rounded-tile',
};

const HEIGHT: Record<SkeletonShape, string> = {
  line: 'h-4',
  tile: 'h-21',
  panel: 'h-24',
};

/** A height utility with no variant in front of it: `h-16`, `h-full`, `h-16!`, `!h-16`. */
const OWN_HEIGHT = /(?:^|\s)!?h-[^\s:]+(?=\s|$)/;

/** One sunken block that keeps the shape of what is coming. No shimmer. */
export function Skeleton({ shape = 'line', width, className }: SkeletonProps) {
  // cn() only joins, so two height classes would both be emitted and the stylesheet's order,
  // not the caller, would pick the winner. Leave the shape's height out when the caller gives one.
  const ownHeight = className !== undefined && OWN_HEIGHT.test(className);
  return (
    <div
      aria-hidden="true"
      className={cn('bg-sunken', RADIUS[shape], ownHeight ? undefined : HEIGHT[shape], className)}
      style={width === undefined ? undefined : { width: `${width}%` }}
    />
  );
}

export interface LoadingStateProps {
  /** What is loading, in words: "Reading prices from the chain…". Announced politely. */
  label: string;
  /** The Skeleton blocks. They are hidden from assistive tech. */
  children?: ReactNode;
  /** Hide the label visually (it is still announced). */
  labelHidden?: boolean;
  className?: string;
}

/** Skeleton blocks plus the status line that says what is loading. */
export function LoadingState({
  label,
  children,
  labelHidden = false,
  className,
}: LoadingStateProps) {
  return (
    <div className={cn('flex flex-col gap-3.5', className)}>
      {children === undefined || children === null ? null : (
        <div aria-hidden="true" className="flex flex-col gap-3">
          {children}
        </div>
      )}
      <span role="status" className={cn('text-ink-2 text-sm', labelHidden && 'sr-only')}>
        {label}
      </span>
    </div>
  );
}
