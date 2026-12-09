import { type ComponentProps, type ReactNode, useId } from 'react';
import { cn } from './cn';

export interface FieldProps extends Omit<ComponentProps<'input'>, 'size' | 'prefix' | 'className'> {
  /** The plain-language label. Always required, even when hidden. */
  label: ReactNode;
  /** Keep the label for assistive tech only. */
  labelHidden?: boolean;
  /** 'quiet' is the 13/18 ink-2 label used for the tick inputs on Compare. */
  labelTone?: 'default' | 'quiet';
  /** Right side of the label row: "Balance 1,000.00". */
  labelAside?: ReactNode;
  /** Unit after the value: "ticks", "per UTC day", "%", a token symbol. */
  unit?: ReactNode;
  /** 'strong' is a token symbol (15px, 600, ink-2). Default 'quiet' (14px ink-3); 'amount' fields default to 'strong'. */
  unitTone?: 'quiet' | 'strong';
  /** Short text before the value, such as a sign. */
  prefix?: ReactNode;
  /** The contract name, shown in mono under the field: "maxWidth". */
  term?: string;
  /** Plain helper under the field. With `term` it follows it after " · ". */
  helper?: ReactNode;
  /** 'caption' is the 13/18 helper used for prices under a tick input. Default 'micro' (12/16). */
  helperSize?: 'micro' | 'caption';
  /** An error replaces the helper, turns the edge red and sets aria-invalid. Say how to fix it. */
  error?: ReactNode;
  /**
   * Marks the input invalid (red edge, aria-invalid) and keeps the helper and term as they are.
   * For one of two fields that share a single message shown elsewhere: point `aria-describedby`
   * at that message.
   */
  invalid?: boolean;
  /**
   * Announce the error when it appears (role="alert"), so the form need not move focus to the
   * field. Default false: the error is only the input's description.
   */
  announceError?: boolean;
  /** 'amount': 56px box with a 24px Space Grotesk value (deposit amounts). */
  size?: 'md' | 'amount';
  /** JetBrains Mono 13px value (addresses, RPC URLs). */
  mono?: boolean;
  /** Class of the outer wrapper: layout only (width, grid column). */
  className?: string;
}

/**
 * A labelled text input with unit, helper, contract term and error. Every native input attribute
 * passes through to the `<input>` (value, onChange, type, inputMode, min, step, placeholder ...).
 */
export function Field({
  label,
  labelHidden = false,
  labelTone = 'default',
  labelAside,
  unit,
  unitTone,
  prefix,
  term,
  helper,
  helperSize = 'micro',
  error,
  invalid = false,
  announceError = false,
  size = 'md',
  mono = false,
  className,
  id,
  disabled,
  'aria-describedby': describedBy,
  ...inputProps
}: FieldProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hasError = error !== undefined && error !== null && error !== false && error !== '';
  const hasHelper = term !== undefined || (helper !== undefined && helper !== null);
  const noteId = hasError || hasHelper ? `${inputId}-note` : undefined;
  const describedByIds = cn(describedBy, noteId) || undefined;
  const strongUnit = (unitTone ?? (size === 'amount' ? 'strong' : 'quiet')) === 'strong';
  const isInvalid = hasError || invalid;
  const hasPrefix = prefix !== undefined && prefix !== null;

  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <div
        className={cn(
          'flex items-baseline justify-between gap-2',
          labelHidden && labelAside === undefined && 'sr-only',
        )}
      >
        <label
          htmlFor={inputId}
          className={cn(
            labelHidden && 'sr-only',
            labelTone === 'quiet' ? 'text-caption text-ink-2' : 'font-medium text-sm leading-5.5',
          )}
        >
          {label}
        </label>
        {labelAside === undefined || labelAside === null ? null : (
          <span className="text-caption text-ink-3 tabular-nums">{labelAside}</span>
        )}
      </div>
      <div
        className={cn(
          'flex items-center rounded-control px-3.5 outline-offset-2 outline-(--focus-ring) has-[input:focus-visible]:outline-2',
          size === 'amount' ? 'h-14' : 'h-12',
          disabled ? 'bg-ground' : 'bg-surface',
          isInvalid
            ? 'border-edge border-negative'
            : disabled
              ? 'border border-line'
              : 'border border-line-strong has-[input:focus-visible]:border-edge has-[input:focus-visible]:border-ink',
        )}
      >
        {hasPrefix ? (
          <span aria-hidden="true" className="text-control text-ink-3">
            {prefix}
          </span>
        ) : null}
        <input
          {...inputProps}
          id={inputId}
          disabled={disabled}
          aria-invalid={isInvalid ? true : undefined}
          aria-describedby={describedByIds}
          className={cn(
            'h-full min-w-0 flex-auto border-0 bg-transparent tabular-nums outline-none',
            // The 4px between the sign and the value belongs to the input, as on the artboards.
            hasPrefix && 'pl-1',
            disabled ? 'cursor-not-allowed text-ink-3' : 'text-ink',
            size === 'amount'
              ? 'font-display text-title-lg tracking-normal'
              : mono
                ? 'font-mono text-caption'
                : 'text-control',
          )}
        />
        {unit === undefined || unit === null ? null : (
          <span
            className={cn(
              'flex-none pl-2',
              strongUnit ? 'font-semibold text-ink-2' : 'text-ink-3 text-sm',
            )}
          >
            {unit}
          </span>
        )}
      </div>
      {hasError ? (
        <span
          id={noteId}
          role={announceError ? 'alert' : undefined}
          className="font-medium text-micro text-negative"
        >
          {error}
        </span>
      ) : hasHelper ? (
        <span
          id={noteId}
          className={cn('text-ink-3', helperSize === 'caption' ? 'text-caption' : 'text-micro')}
        >
          {term === undefined ? null : <span className="font-mono">{term}</span>}
          {term !== undefined && helper !== undefined && helper !== null ? ' · ' : null}
          {helper}
        </span>
      ) : null}
    </div>
  );
}
