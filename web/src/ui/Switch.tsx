import type { ReactNode } from 'react';
import { cn } from './cn';

export interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  /** Accessible name. Give this or `labelledBy`. */
  label?: string;
  /** id of the element that names the switch (for example the step heading). */
  labelledBy?: string;
  /** id of a longer description. */
  describedBy?: string;
  /** The words next to the track. Default "On" / "Off". Pass null to show the track only. */
  onText?: ReactNode;
  offText?: ReactNode;
  disabled?: boolean;
  id?: string;
  className?: string;
}

/** An on/off switch: a real button with role="switch", so Space and Enter toggle it. */
export function Switch({
  checked,
  onChange,
  label,
  labelledBy,
  describedBy,
  onText = 'On',
  offText = 'Off',
  disabled = false,
  id,
  className,
}: SwitchProps) {
  const stateText = checked ? onText : offText;
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'inline-flex min-h-11 flex-none items-center gap-2.5 rounded-full border-0 bg-transparent p-0 font-semibold',
        disabled ? 'text-ink-3' : 'text-ink',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'inline-flex h-9 w-15 flex-none rounded-full p-1 transition-colors duration-150',
          disabled ? 'bg-sunken' : checked ? 'bg-ink' : 'bg-line-strong',
        )}
      >
        <span
          className={cn(
            'size-7 rounded-full transition-transform duration-150',
            checked ? 'translate-x-6' : 'translate-x-0',
            disabled ? 'bg-line-strong' : checked ? 'bg-lime' : 'bg-white',
          )}
        />
      </span>
      {stateText === null || stateText === undefined ? null : <span>{stateText}</span>}
    </button>
  );
}
