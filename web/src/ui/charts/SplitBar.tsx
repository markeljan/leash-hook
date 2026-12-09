import { cn } from '../cn';

export interface SplitBarPart {
  label: string;
  value: number;
  /** Token colour. */
  tone: 'lime' | 'cobalt' | 'ink-3' | 'positive' | 'warning' | 'negative';
}

const FILL: Record<SplitBarPart['tone'], string> = {
  lime: 'bg-lime',
  cobalt: 'bg-cobalt',
  'ink-3': 'bg-ink-3',
  positive: 'bg-positive',
  warning: 'bg-warning',
  negative: 'bg-negative',
};

/** One horizontal bar split into parts by value (a 100% stacked bar), with a legend under it. */
export function SplitBar({
  parts,
  label,
  format = (v) => String(v),
  className,
}: {
  parts: readonly SplitBarPart[];
  label: string;
  format?: (value: number) => string;
  className?: string;
}) {
  const total = parts.reduce((s, p) => s + Math.max(0, p.value), 0);
  return (
    <figure className={cn('m-0 flex flex-col gap-2', className)} aria-label={label}>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-sunken" aria-hidden="true">
        {total > 0
          ? parts.map((p) => (
              <div
                key={p.label}
                className={cn('h-full transition-[width] duration-300', FILL[p.tone])}
                style={{ width: `${(Math.max(0, p.value) / total) * 100}%` }}
              />
            ))
          : null}
      </div>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-ink-2">
        {parts.map((p) => (
          <span key={p.label} className="inline-flex items-center gap-1.5">
            <span className={cn('size-2.5 rounded-full', FILL[p.tone])} aria-hidden="true" />
            {p.label} <span className="font-medium text-ink tabular-nums">{format(p.value)}</span>
            {total > 0 ? (
              <span className="text-ink-3 tabular-nums">
                {Math.round((Math.max(0, p.value) / total) * 100)}%
              </span>
            ) : null}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
