import type { ComponentProps, ReactNode } from 'react';
import { cn } from './cn';

export interface MonoProps extends Omit<ComponentProps<'span'>, 'className' | 'children'> {
  /** 13px (addresses, inline contract terms) or 12px (the contract name under a field). Default: inherits the size. */
  size?: 12 | 13;
  className?: string;
  children: ReactNode;
}

/**
 * Contract terms and addresses: JetBrains Mono. Every other attribute of a `<span>` passes
 * through (`aria-hidden`, `aria-label`, `title`, `id`, `data-*`, `ref`).
 */
export function Mono({ size, className, children, ...rest }: MonoProps) {
  return (
    <span
      {...rest}
      className={cn(
        'font-mono',
        size === 12 && 'text-micro',
        size === 13 && 'text-caption',
        className,
      )}
    >
      {children}
    </span>
  );
}

export type StatusDotTone = 'positive' | 'warning' | 'negative' | 'lime' | 'neutral';

export interface StatusDotProps {
  /** Default 'positive'. */
  tone?: StatusDotTone;
  /** 8px (network pill, testnet strip) or 7px (inside chips). Default 8. */
  size?: 7 | 8;
  className?: string;
}

const DOT_TONE: Record<StatusDotTone, string> = {
  positive: 'bg-positive',
  warning: 'bg-warning',
  negative: 'bg-negative',
  lime: 'bg-lime',
  neutral: 'bg-ink-3',
};

/** A decorative status dot. The words next to it carry the meaning. */
export function StatusDot({ tone = 'positive', size = 8, className }: StatusDotProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block flex-none rounded-full',
        size === 8 ? 'size-2' : 'size-1.75',
        DOT_TONE[tone],
        className,
      )}
    />
  );
}
