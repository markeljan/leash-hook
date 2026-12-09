import { type ReactNode, useId } from 'react';
import { cn } from './cn';

export type PillValue = string | number;

export interface PillOption<T extends PillValue> {
  value: T;
  /** Label. May hold a tag: <>#3 TrailingRange <Chip size="xs" tone="lime-flat">Auto</Chip></>. */
  label: ReactNode;
  /** Accessible name when the label alone is not enough. */
  ariaLabel?: string;
  disabled?: boolean;
}

export interface SegmentedPillsProps<T extends PillValue> {
  options: readonly PillOption<T>[];
  /** The pressed value, a list of pressed values (multi-select), or null for none. */
  value: T | readonly T[] | null;
  /** Called with the option that was pressed. The caller decides what that means (select, toggle). */
  onChange: (value: T) => void;
  /** 'pill': round filter pills (default). 'box': 12px-radius quick-amount buttons that fill lime-soft. */
  shape?: 'pill' | 'box';
  /** Visible 14px ink-3 label before the pills ("Showing", "Set both to"). It also names the group. */
  label?: string;
  /** Accessible name when there is no visible label. */
  ariaLabel?: string;
  /** After the pills: a quiet button such as "Clear pins". */
  trailing?: ReactNode;
  className?: string;
}

/** The class of a main-navigation pill. Put it on a router `<Link>`; the current page is marked by aria-current="page". */
export const navPillClass =
  'inline-flex min-h-11 items-center rounded-full px-4 font-medium text-ink-2 no-underline not-aria-[current=page]:hover:bg-ground not-aria-[current=page]:hover:text-ink aria-[current=page]:bg-ink aria-[current=page]:text-white';

/** A row of toggle buttons (aria-pressed) that wraps. One option, several or none may be pressed. */
export function SegmentedPills<T extends PillValue>({
  options,
  value,
  onChange,
  shape = 'pill',
  label,
  ariaLabel,
  trailing,
  className,
}: SegmentedPillsProps<T>) {
  const labelId = useId();
  const isPressed = (candidate: T) =>
    Array.isArray(value) ? value.includes(candidate) : value === candidate;

  return (
    // biome-ignore lint/a11y/useSemanticElements: a group of toggle buttons, not form fields, so not a fieldset
    <div
      role="group"
      aria-label={label ? undefined : ariaLabel}
      aria-labelledby={label ? labelId : undefined}
      className={cn('flex flex-wrap items-center gap-2', className)}
    >
      {label ? (
        <span id={labelId} className="text-ink-3 text-sm">
          {label}
        </span>
      ) : null}
      {options.map((option) => {
        const pressed = isPressed(option.value);
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={pressed}
            aria-label={option.ariaLabel}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex min-h-11 items-center justify-center gap-2 px-3.5 font-semibold',
              shape === 'pill' ? 'rounded-full text-sm' : 'min-w-14 rounded-control',
              option.disabled
                ? 'border border-line bg-sunken text-ink-3'
                : pressed
                  ? shape === 'pill'
                    ? 'border-edge border-select bg-surface text-ink'
                    : 'border-edge border-select bg-lime-soft text-ink'
                  : shape === 'pill'
                    ? 'border border-line-strong bg-surface text-ink-2 hover:bg-ground'
                    : 'border border-line-strong bg-surface text-ink hover:bg-ground',
            )}
          >
            {option.label}
          </button>
        );
      })}
      {trailing}
    </div>
  );
}
