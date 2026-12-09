import { cn } from '../cn';
import { extent, linearScale, linePath } from './scale';

export interface SparklineProps {
  values: readonly number[];
  /** Accessible summary. Without it the line is decoration (aria-hidden). */
  label?: string;
  width?: number;
  height?: number;
  /** Token colour of the line. Default cobalt. */
  tone?: 'cobalt' | 'ink' | 'positive' | 'negative' | 'lime';
  /** Fill the area under the line, faintly. */
  area?: boolean;
  className?: string;
}

const STROKE: Record<NonNullable<SparklineProps['tone']>, string> = {
  cobalt: 'var(--color-cobalt)',
  ink: 'var(--color-ink)',
  positive: 'var(--color-positive)',
  negative: 'var(--color-negative)',
  lime: 'var(--color-lime-edge)',
};

/** A tiny trend line for tiles and cards. Scales to its box. */
export function Sparkline({
  values,
  label,
  width = 120,
  height = 32,
  tone = 'cobalt',
  area = false,
  className,
}: SparklineProps) {
  if (values.length < 2) return null;
  const x = linearScale(0, values.length - 1, 1, width - 1);
  const [lo, hi] = extent(values, 0.12);
  const y = linearScale(lo, hi, height - 2, 2);
  const pts = values.map((v, i) => [x(i), y(v)] as const);
  const d = linePath(pts);
  const first = pts[0] ?? [0, 0];
  const last = pts[pts.length - 1] ?? first;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={cn('block h-8 w-full overflow-visible', className)}
      role="img"
      aria-label={label ?? 'Trend'}
      aria-hidden={label ? undefined : true}
    >
      {area ? (
        <path
          d={`${d} L${last[0]} ${height} L${first[0]} ${height} Z`}
          fill={STROKE[tone]}
          opacity="0.12"
        />
      ) : null}
      <path
        d={d}
        fill="none"
        stroke={STROKE[tone]}
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={last[0]} cy={last[1]} r="2.5" fill={STROKE[tone]} />
    </svg>
  );
}
