import { cn } from '../cn';

export interface DotRowProps {
  /** Dots drawn filled. */
  count: number;
  /** Dots drawn in all (filled first, then hollow). Default `count`. */
  of?: number;
  /** "+N" after the dots, for counts past what is drawn. */
  more?: number;
  /** Accessible summary. Without it the row is decoration (aria-hidden). */
  label?: string;
  size?: 'sm' | 'md';
  tone?: 'ink' | 'lime' | 'cobalt';
  className?: string;
}

const FILL: Record<NonNullable<DotRowProps['tone']>, string> = {
  ink: 'bg-ink border-ink',
  lime: 'bg-lime border-select',
  cobalt: 'bg-cobalt border-cobalt',
};

/** A row of dots: a count you can see at a glance (moves per day, slots used). */
export function DotRow({
  count,
  of,
  more = 0,
  label,
  size = 'md',
  tone = 'lime',
  className,
}: DotRowProps) {
  const total = Math.max(count, of ?? count);
  const visual = (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex flex-wrap items-center',
        size === 'sm' ? 'gap-0.5' : 'gap-1',
        className,
      )}
    >
      {Array.from({ length: total }, (_, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: the dots are interchangeable
          key={index}
          className={cn(
            'block flex-none rounded-full border transition-colors duration-300',
            size === 'sm' ? 'size-1.5' : 'size-3',
            index < count ? FILL[tone] : 'border-line-strong bg-surface',
          )}
        />
      ))}
      {more > 0 ? (
        <span
          className={cn('text-ink-3 tabular-nums', size === 'sm' ? 'text-[9px]' : 'text-micro')}
        >
          +{more}
        </span>
      ) : null}
    </span>
  );
  return label ? (
    <span role="img" aria-label={label} className="inline-flex">
      {visual}
    </span>
  ) : (
    visual
  );
}
