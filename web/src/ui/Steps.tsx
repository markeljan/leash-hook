import { Check, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './cn';
import { Spinner } from './Spinner';

export type StepState = 'step' | 'todo' | 'final' | 'done' | 'active' | 'pending' | 'failed';
export type StepBadgeSize = 24 | 26 | 28 | 32;

export interface StepBadgeProps {
  /** The number shown (not used by 'done', 'active' and 'failed'). */
  n?: number;
  /**
   * step: lime disc with a Space Grotesk number (page steps). todo: ink outline, something still to do.
   * final: lime with an ink edge, the last step. done: green disc with a check.
   * active: lime disc with a spinner. pending: grey outline, not reached yet.
   * failed: red disc with a cross, the step that did not go through.
   */
  state?: StepState;
  /** Default 32 for 'step', 28 for 'done', 'active', 'pending' and 'failed', 24 otherwise. */
  size?: StepBadgeSize;
  className?: string;
}

const SIZE: Record<StepBadgeSize, string> = {
  24: 'size-6',
  26: 'size-6.5',
  28: 'size-7',
  32: 'size-8',
};

const STATE: Record<StepState, string> = {
  step: 'border-edge border-ink bg-lime font-bold font-display text-body text-ink',
  todo: 'border-edge border-ink font-bold text-ink text-micro',
  final: 'border-edge border-ink bg-lime font-bold text-ink text-micro',
  done: 'bg-positive text-white',
  active: 'border-edge border-ink bg-lime text-ink',
  pending: 'border-edge border-line-strong font-bold text-ink-3 text-micro',
  failed: 'bg-negative text-white',
};

function defaultSize(state: StepState): StepBadgeSize {
  if (state === 'step') return 32;
  if (state === 'done' || state === 'active' || state === 'pending' || state === 'failed')
    return 28;
  return 24;
}

/** The numbered disc of a step. Decorative: the step's own text says where things stand. */
export function StepBadge({ n, state = 'step', size, className }: StepBadgeProps) {
  const resolved = size ?? defaultSize(state);
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex flex-none items-center justify-center rounded-full tabular-nums',
        SIZE[resolved],
        STATE[state],
        className,
      )}
    >
      {state === 'done' ? (
        <Check size={resolved >= 28 ? 14 : 13} strokeWidth={3.2} />
      ) : state === 'active' ? (
        <Spinner size={14} strokeWidth={3} />
      ) : state === 'failed' ? (
        <X size={resolved >= 28 ? 14 : 13} strokeWidth={3.2} />
      ) : (
        n
      )}
    </span>
  );
}

export interface StepListProps {
  /** 8px between rows (the review list) or 12px (transaction progress). Default 12. */
  gap?: 8 | 12;
  /** Accessible name of the list. */
  label?: string;
  className?: string;
  children: ReactNode;
}

/** An ordered list of StepItem rows. */
export function StepList({ gap = 12, label, className, children }: StepListProps) {
  return (
    <ol
      aria-label={label}
      className={cn('flex flex-col text-sm', gap === 8 ? 'gap-2' : 'gap-3', className)}
    >
      {children}
    </ol>
  );
}

export interface StepItemProps {
  /** todo, final, done, active, pending or failed. Default 'todo'. */
  state?: Exclude<StepState, 'step'>;
  n?: number;
  size?: StepBadgeSize;
  /** The step, in plain words. */
  children: ReactNode;
  /**
   * A second line under the step: "Waiting for you". A failed step shows "Did not go through"
   * unless you pass other words; pass `null` to leave the line out.
   */
  sub?: ReactNode;
  /** Words for assistive tech that the badge shows only as a picture. Default: "Done" / "In progress" / "Failed" for those states. */
  statusText?: string;
}

/** What a failed step says under its text when the caller gives no words of its own. */
export const STEP_FAILED_TEXT = 'Did not go through';

const DEFAULT_STATUS: Partial<Record<StepState, string>> = {
  done: 'Done',
  active: 'In progress',
  failed: 'Failed',
};

/**
 * One row: badge plus text. Done and pending rows are muted; the active and the failed row are
 * bold. A failed row says so three ways: the red cross, the red line of words under it and the
 * "Failed" prefix for assistive tech.
 */
export function StepItem({ state = 'todo', n, size, children, sub, statusText }: StepItemProps) {
  const status = statusText ?? DEFAULT_STATUS[state];
  const badgeSize = size ?? defaultSize(state);
  const failed = state === 'failed';
  const line = sub === undefined && failed ? STEP_FAILED_TEXT : sub;
  return (
    <li
      className={cn('flex items-center', badgeSize >= 28 ? 'gap-3' : 'gap-2.5')}
      aria-current={state === 'active' ? 'step' : undefined}
    >
      <StepBadge n={n} state={state} size={badgeSize} />
      <span className="flex min-w-0 flex-col">
        <span
          className={cn(
            (state === 'active' || failed) && 'font-semibold',
            (state === 'done' || state === 'pending') && 'text-ink-3',
          )}
        >
          {status ? <span className="sr-only">{status}: </span> : null}
          {children}
        </span>
        {line === undefined || line === null ? null : (
          <span className={cn('text-caption', failed ? 'font-medium text-negative' : 'text-ink-3')}>
            {line}
          </span>
        )}
      </span>
    </li>
  );
}
