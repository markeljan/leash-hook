import { Card, cn, LoadingState, Skeleton } from '../../ui';

const COLUMNS: Record<2 | 3 | 4, string> = {
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-2 sm:grid-cols-4',
};

function indexes(count: number): number[] {
  return Array.from({ length: Math.max(0, Math.floor(count)) }, (_, index) => index);
}

export interface SkeletonStatRowProps {
  /** How many stat tiles are coming. Default 3. */
  count?: 2 | 3 | 4;
  className?: string;
}

/** A row of stat tiles that are still loading. Decorative: pair it with a `LoadingState` label. */
export function SkeletonStatRow({ count = 3, className }: SkeletonStatRowProps) {
  return (
    <div aria-hidden="true" className={cn('grid gap-2.5', COLUMNS[count], className)}>
      {indexes(count).map((index) => (
        <Skeleton key={index} shape="tile" />
      ))}
    </div>
  );
}

export interface SkeletonListProps {
  /** How many rows are coming. Default 3. */
  rows?: number;
  className?: string;
}

const LINE_WIDTHS = [70, 45, 60, 35] as const;

/** Lines of text that are still loading, in the drawn rhythm (70%, 45%, ...). */
export function SkeletonList({ rows = 3, className }: SkeletonListProps) {
  return (
    <div aria-hidden="true" className={cn('flex flex-col gap-3', className)}>
      {indexes(rows).map((index) => (
        <Skeleton key={index} width={LINE_WIDTHS[index % LINE_WIDTHS.length]} />
      ))}
    </div>
  );
}

export interface SkeletonCardsProps {
  /** How many cards are coming. Default 2. */
  count?: number;
  /** Stat tiles in each card. Default 3. */
  stats?: 2 | 3 | 4;
  className?: string;
}

/** Whole cards that are still loading: a title line, a stat row and a panel in each. */
export function SkeletonCards({ count = 2, stats = 3, className }: SkeletonCardsProps) {
  return (
    <div aria-hidden="true" className={cn('flex flex-col gap-4', className)}>
      {indexes(count).map((index) => (
        <Card key={index} as="div" className="flex flex-col gap-3">
          <Skeleton width={45} />
          <SkeletonStatRow count={stats} />
          <Skeleton shape="panel" />
        </Card>
      ))}
    </div>
  );
}

export interface LoadingViewProps {
  /** What is loading, in words. Announced politely. Default "Reading prices from the chain…". */
  label?: string;
  /** Hide the label visually (it is still announced). */
  labelHidden?: boolean;
  /**
   * The shape of what is coming: 'section' (stat row, two lines, a panel: the drawn block),
   * 'stats' (a stat row), 'list' (lines), 'cards' (whole cards). Default 'section'.
   */
  shape?: 'section' | 'stats' | 'list' | 'cards';
  className?: string;
}

/** The "Loading" state: blocks that keep the shape of what is coming, plus what is loading. */
export function LoadingView({
  label = 'Reading prices from the chain…',
  labelHidden,
  shape = 'section',
  className,
}: LoadingViewProps) {
  return (
    <LoadingState label={label} labelHidden={labelHidden} className={className}>
      {shape === 'stats' ? <SkeletonStatRow /> : null}
      {shape === 'list' ? <SkeletonList /> : null}
      {shape === 'cards' ? <SkeletonCards /> : null}
      {shape === 'section' ? (
        <>
          <SkeletonStatRow />
          <Skeleton width={70} />
          <Skeleton width={45} />
          <Skeleton shape="panel" />
        </>
      ) : null}
    </LoadingState>
  );
}
