import { cn } from './cn';

export interface SpinnerProps {
  /** Pixel size of the square. Default 16. */
  size?: number;
  /** Stroke width in the 24 unit grid. Default 2.6 (the design uses 3 inside a step badge). */
  strokeWidth?: number;
  /** When set, the spinner is announced (role="status") with this text. Otherwise it is decorative. */
  label?: string;
  /** Colour comes from the text colour: pass text-lime, text-ink ... */
  className?: string;
}

/** The design's spinner: three quarters of a circle, round cap, turning. */
export function Spinner({ size = 16, strokeWidth = 2.6, label, className }: SpinnerProps) {
  const arc = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      aria-hidden="true"
      className={cn('flex-none animate-spin', label ? undefined : className)}
    >
      <path d="M12 3a9 9 0 1 0 9 9" />
    </svg>
  );
  if (!label) return arc;
  return (
    <span role="status" className={cn('inline-flex items-center', className)}>
      {arc}
      <span className="sr-only">{label}</span>
    </span>
  );
}
