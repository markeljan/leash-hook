import { type ReactNode, useId } from 'react';
import { cn } from './cn';

export interface SliderProps {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  /** Turns the number into the text shown at the right and read out by screen readers: "120 ticks". */
  format?: (value: number) => string;
  /** The contract name, in mono under the slider. */
  term?: string;
  /** Plain helper. With `term` it follows it after " · ". */
  helper?: ReactNode;
  /** 'cobalt' is used for the average-price rule (value text and thumb in cobalt). Default 'ink'. */
  tone?: 'ink' | 'cobalt';
  /** 'semibold' for a slider that is its own section ("History to replay"). Default 'medium'. */
  labelWeight?: 'medium' | 'semibold';
  /** An error replaces the helper. */
  error?: ReactNode;
  disabled?: boolean;
  id?: string;
  /** Class of the outer wrapper: layout only. */
  className?: string;
}

/**
 * A native range input with its label, current value and helper.
 * The visible row is 28px tall as drawn; the input itself is 44px tall so it stays easy to hit.
 */
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  format,
  term,
  helper,
  tone = 'ink',
  labelWeight = 'medium',
  error,
  disabled = false,
  id,
  className,
}: SliderProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hasError = error !== undefined && error !== null && error !== false && error !== '';
  const hasHelper = term !== undefined || (helper !== undefined && helper !== null);
  const noteId = hasError || hasHelper ? `${inputId}-note` : undefined;
  const text = format ? format(value) : String(value);

  return (
    <div className={cn('flex min-w-0 flex-col gap-0.5', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label
          htmlFor={inputId}
          className={labelWeight === 'semibold' ? 'font-semibold' : 'font-medium'}
        >
          {label}
        </label>
        <span
          aria-hidden="true"
          className={cn(
            'font-semibold tabular-nums',
            tone === 'cobalt' ? 'text-cobalt' : undefined,
            disabled && 'text-ink-3',
          )}
        >
          {text}
        </span>
      </div>
      <div className="relative h-7 rounded-band outline-offset-2 outline-(--focus-ring) has-[input:focus-visible]:outline-2">
        <input
          id={inputId}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          aria-valuetext={text}
          aria-invalid={hasError ? true : undefined}
          aria-describedby={noteId}
          onChange={(event) => onChange(Number(event.currentTarget.value))}
          className={cn(
            '-inset-y-2 absolute inset-x-0 m-0 h-11 w-full outline-none',
            tone === 'cobalt' ? 'accent-cobalt' : 'accent-ink',
            disabled ? 'cursor-not-allowed' : 'cursor-pointer',
          )}
        />
      </div>
      {hasError ? (
        <span id={noteId} className="font-medium text-micro text-negative">
          {error}
        </span>
      ) : hasHelper ? (
        <span id={noteId} className="text-ink-3 text-micro">
          {term === undefined ? null : <span className="font-mono">{term}</span>}
          {term !== undefined && helper !== undefined && helper !== null ? ' · ' : null}
          {helper}
        </span>
      ) : null}
    </div>
  );
}
