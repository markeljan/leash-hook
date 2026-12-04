import { createContext, type ReactNode, useContext } from 'react';
import { cn } from './cn';

interface KeyValueListState {
  variant: 'ruled' | 'plain';
  density: 'default' | 'compact';
}

const KeyValueListContext = createContext<KeyValueListState>({
  variant: 'ruled',
  density: 'default',
});

export interface KeyValueListProps {
  /**
   * ruled: every row has a line above it (review lists, strategy cards).
   * plain: no lines, 6px between rows, for use inside a neutral callout.
   */
  variant?: 'ruled' | 'plain';
  /** Row padding of the ruled variant: 10px (default) or 9px ('compact', strategy cards). */
  density?: 'default' | 'compact';
  /** Also draw a line under the last row. */
  closed?: boolean;
  className?: string;
  children: ReactNode;
}

/** A description list of label / value rows. Put KeyValue rows inside. */
export function KeyValueList({
  variant = 'ruled',
  density = 'default',
  closed = false,
  className,
  children,
}: KeyValueListProps) {
  return (
    <KeyValueListContext value={{ variant, density }}>
      <dl
        className={cn(
          'flex flex-col text-sm leading-5.5',
          variant === 'plain' && 'gap-1.5',
          closed && 'border-line border-b',
          className,
        )}
      >
        {children}
      </dl>
    </KeyValueListContext>
  );
}

export interface KeyValueProps {
  label: ReactNode;
  /** The value, right aligned. */
  children: ReactNode;
  /** A second line under the value, regular weight ink-3. */
  sub?: ReactNode;
  /** 'semibold' (default) or 'medium' (strategy cards, guardrail summary). */
  weight?: 'semibold' | 'medium';
  tone?: 'ink' | 'positive' | 'negative';
  /** The total row: 1.5px ink lines above and below, value in Space Grotesk 18px. */
  total?: boolean;
}

/** One row of a KeyValueList. */
export function KeyValue({
  label,
  children,
  sub,
  weight = 'semibold',
  tone = 'ink',
  total = false,
}: KeyValueProps) {
  const { variant, density } = useContext(KeyValueListContext);
  return (
    <div
      className={cn(
        'flex justify-between gap-3',
        total
          ? 'border-t-edge border-b-edge border-ink py-3'
          : variant === 'ruled'
            ? cn('border-line border-t', density === 'compact' ? 'py-2.25' : 'py-2.5')
            : undefined,
      )}
    >
      <dt className={total ? 'font-semibold' : 'text-ink-3'}>{label}</dt>
      <dd
        className={cn(
          'text-right tabular-nums',
          total
            ? 'font-display text-title-xs'
            : weight === 'medium'
              ? 'font-medium'
              : 'font-semibold',
          tone === 'positive' && 'text-positive',
          tone === 'negative' && 'text-negative',
        )}
      >
        {children}
        {sub === undefined || sub === null ? null : (
          <span className="block font-normal text-ink-3">{sub}</span>
        )}
      </dd>
    </div>
  );
}
