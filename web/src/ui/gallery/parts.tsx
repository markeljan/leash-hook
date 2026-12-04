import type { ReactNode } from 'react';
import { Card, cn } from '..';

/** A made-up address for the gallery. Never a real contract. */
export const SAMPLE_ADDRESS = `0x${'12ab34cd'.repeat(5)}`;
export const SAMPLE_HASH = `0x${'9f8e7d6c'.repeat(8)}`;

export function Section({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card padding={28} className={cn('flex min-w-0 flex-col gap-4', className)}>
      <h2 className="font-display text-figure-sm">{title}</h2>
      {children}
    </Card>
  );
}

/** The 13px / 600 ink-3 sub-heading used on the design system board. */
export function Sub({ children }: { children: ReactNode }) {
  return <span className="font-semibold text-caption text-ink-3 leading-5.5">{children}</span>;
}

/** The 12/16 ink-3 note under a specimen. */
export function Note({ children }: { children: ReactNode }) {
  return <span className="text-ink-3 text-micro">{children}</span>;
}

export function Row({
  children,
  className,
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <div id={id} className={cn('flex flex-wrap items-center gap-3', className)}>
      {children}
    </div>
  );
}

export function Swatch({
  className,
  name,
  value,
}: {
  className: string;
  name: string;
  value: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className={cn('h-12 rounded-control', className)} />
      <span className="font-semibold text-sm leading-5.5">{name}</span>
      <span className="font-mono text-ink-3 text-micro">{value}</span>
    </div>
  );
}

export function TypeRow({
  sample,
  name,
  spec,
  last = false,
}: {
  sample: ReactNode;
  name: string;
  spec: string;
  last?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex items-baseline justify-between gap-4',
        last ? undefined : 'border-line border-b pb-3.5',
      )}
    >
      <span className="min-w-0">{sample}</span>
      <span className="flex-none text-right text-ink-3 text-micro">
        {name}
        <br />
        {spec}
      </span>
    </div>
  );
}
