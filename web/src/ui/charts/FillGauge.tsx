import { cn } from '../cn';

export interface FillGaugeProps {
  /** 0 to 100. */
  percent: number;
  /** Accessible summary. Without it the gauge is decoration (aria-hidden). */
  label?: string;
  size?: 'sm' | 'md';
  tone?: 'lime' | 'cobalt' | 'ink';
  className?: string;
}

const FILL: Record<NonNullable<FillGaugeProps['tone']>, string> = {
  lime: 'bg-lime',
  cobalt: 'bg-cobalt',
  ink: 'bg-ink',
};

/** A horizontal fill bar for a share (at least 50% working). The fill animates as it changes. */
export function FillGauge({
  percent,
  label,
  size = 'md',
  tone = 'lime',
  className,
}: FillGaugeProps) {
  const value = Math.min(100, Math.max(0, percent));
  const visual = (
    <span
      aria-hidden="true"
      className={cn(
        'relative block w-full overflow-hidden rounded-full border border-line-strong bg-sunken',
        size === 'sm' ? 'h-1.5' : 'h-3.5',
        className,
      )}
    >
      <span
        className={cn(
          'absolute inset-y-0 left-0 block border-select border-r transition-[width] duration-300 motion-reduce:transition-none',
          FILL[tone],
        )}
        style={{ width: `${value}%` }}
      />
    </span>
  );
  return label ? (
    <span role="img" aria-label={label} className="block w-full">
      {visual}
    </span>
  ) : (
    visual
  );
}
