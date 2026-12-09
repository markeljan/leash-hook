import { Check } from 'lucide-react';
import { createContext, type KeyboardEvent, type ReactNode, useContext, useId } from 'react';
import { cn } from './cn';

export type ChoiceValue = string | number;
export type ChoiceSize = 'lg' | 'sm' | 'row' | 'tile';

interface ChoiceGroupState {
  value: ChoiceValue | null;
  select: (value: ChoiceValue) => void;
  size: ChoiceSize;
  disabled: boolean;
}

const ChoiceGroupContext = createContext<ChoiceGroupState | null>(null);

export interface ChoiceGroupProps<T extends ChoiceValue> {
  /** The selected value, or null when nothing is selected yet. */
  value: T | null;
  onChange: (value: T) => void;
  /** Accessible name of the group. Give this or `labelledBy`. */
  label?: string;
  labelledBy?: string;
  /** Size of every card in the group. Default 'lg'. */
  size?: ChoiceSize;
  disabled?: boolean;
  /** Layout of the cards: a grid or a column, for example "grid-fit-[220px] gap-3". */
  className?: string;
  children: ReactNode;
}

const ARROW_NEXT = new Set(['ArrowRight', 'ArrowDown']);
const ARROW_PREV = new Set(['ArrowLeft', 'ArrowUp']);

/**
 * A single-choice group with radio semantics: one tab stop, arrow keys move and select,
 * Home and End jump to the ends, Space selects.
 */
export function ChoiceGroup<T extends ChoiceValue>({
  value,
  onChange,
  label,
  labelledBy,
  size = 'lg',
  disabled = false,
  className,
  children,
}: ChoiceGroupProps<T>) {
  const select = (next: ChoiceValue) => onChange(next as T);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const isNext = ARROW_NEXT.has(event.key);
    const isPrev = ARROW_PREV.has(event.key);
    if (!isNext && !isPrev && event.key !== 'Home' && event.key !== 'End') return;
    if (!(event.target instanceof HTMLElement) || event.target.getAttribute('role') !== 'radio')
      return;
    const radios = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]:not(:disabled)'),
    );
    if (radios.length === 0) return;
    const current = radios.indexOf(event.target as HTMLButtonElement);
    let target: number;
    if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = radios.length - 1;
    else if (current === -1) target = 0;
    else target = (current + (isNext ? 1 : -1) + radios.length) % radios.length;
    event.preventDefault();
    const radio = radios[target];
    if (!radio) return;
    radio.focus();
    // Selection follows focus, as in a native radio group.
    radio.click();
  };

  return (
    <ChoiceGroupContext value={{ value, select, size, disabled }}>
      <div
        role="radiogroup"
        aria-label={label}
        aria-labelledby={labelledBy}
        aria-disabled={disabled ? true : undefined}
        onKeyDown={handleKeyDown}
        className={className}
        data-choice-empty={value === null ? '' : undefined}
      >
        {children}
      </div>
    </ChoiceGroupContext>
  );
}

export interface ChoiceCardProps {
  /** Inside a ChoiceGroup: the value this card stands for. */
  value?: ChoiceValue;
  /** Outside a group: whether the card is on (it then behaves as a toggle button with aria-pressed). */
  selected?: boolean;
  /** Outside a group: called when the card is pressed. */
  onSelect?: () => void;
  /** Outside a group only; inside one the group sets it. Default 'lg'. */
  size?: ChoiceSize;
  title: ReactNode;
  /** Right side of the title row (a chain id in mono). Replaces the check disc. */
  titleAside?: ReactNode;
  /** Icon before the title (the direction arrow of a `tile`). */
  icon?: ReactNode;
  description?: ReactNode;
  /** Under the description: a chip. */
  footer?: ReactNode;
  /** The option that is already in effect: dashed, not selectable, tagged "Current". */
  current?: boolean;
  /** Text of that tag. Default "Current". */
  currentLabel?: string;
  /** Show the ink disc with a lime check when selected. Default: true for 'lg' and 'row'. */
  showCheck?: boolean;
  disabled?: boolean;
  /**
   * When set, the card is disabled and this line takes the place of the description, so the card
   * says why ("Price now" on the tile of the tick the pool is already at). It is also the
   * button's description for assistive tech.
   */
  disabledReason?: ReactNode;
  /**
   * Accessible name of the card when its visible text is not enough on its own ("Move the price
   * up to tick +120"). Default: the card's text.
   */
  ariaLabel?: string;
  /**
   * 'roomy' is the 'lg' card of Network settings: 8px between the parts, a 24px title row and no
   * extra space above the footer (138px tall with a two-line description and a chip; the default
   * gives 136px). Other sizes ignore it. Default 'default'.
   */
  spacing?: 'default' | 'roomy';
  className?: string;
}

const BOX: Record<ChoiceSize, string> = {
  lg: 'items-start gap-1.5 rounded-choice p-4 text-left',
  sm: 'items-start gap-1 rounded-tile p-3 text-left',
  row: 'items-start gap-0.5 rounded-tile px-3.5 py-3 text-left',
  tile: 'min-h-18 items-center justify-center gap-0.5 rounded-tile p-2.5 text-center',
};

/** The 'lg' card as drawn on Network settings: 8px gaps. */
const BOX_LG_ROOMY = 'items-start gap-2 rounded-choice p-4 text-left';

const TITLE: Record<ChoiceSize, string> = {
  lg: 'font-display text-title-xs leading-5.5',
  sm: 'font-semibold',
  row: 'font-semibold',
  tile: 'inline-flex items-center gap-1.5 font-display text-title-sm tabular-nums',
};

/**
 * A card you choose. Inside a ChoiceGroup it is a radio (role="radio", roving tab stop);
 * on its own it is a toggle button (aria-pressed).
 */
export function ChoiceCard({
  value,
  selected,
  onSelect,
  size,
  title,
  titleAside,
  icon,
  description,
  footer,
  current = false,
  currentLabel = 'Current',
  showCheck,
  disabled = false,
  disabledReason,
  ariaLabel,
  spacing = 'default',
  className,
}: ChoiceCardProps) {
  const group = useContext(ChoiceGroupContext);
  const reasonId = useId();
  const resolvedSize = group?.size ?? size ?? 'lg';
  const inGroup = group !== null && value !== undefined;
  const hasReason =
    disabledReason !== undefined && disabledReason !== null && disabledReason !== false;
  const isSelected = !current && (inGroup ? group.value === value : selected === true);
  const isDisabled = disabled || hasReason || current || (group?.disabled ?? false);
  const roomy = spacing === 'roomy' && resolvedSize === 'lg';
  const body = hasReason ? disabledReason : description;
  const withCheck = showCheck ?? (resolvedSize === 'lg' || resolvedSize === 'row');
  // Roving tab stop: the selected card, or every card while nothing is selected.
  const tabIndex = inGroup && !isSelected && group.value !== null ? -1 : 0;

  const handleClick = () => {
    if (inGroup) group.select(value);
    else onSelect?.();
  };

  const aside =
    titleAside !== undefined && titleAside !== null ? (
      titleAside
    ) : current ? (
      <span className="rounded-full border border-line-strong bg-surface px-2.5 py-px font-semibold text-micro">
        {currentLabel}
      </span>
    ) : isSelected && withCheck ? (
      <span
        aria-hidden="true"
        className="inline-flex size-5.5 flex-none items-center justify-center rounded-full bg-ink text-lime on-ink"
      >
        <Check size={13} strokeWidth={3.2} />
      </span>
    ) : null;

  const titleNode = (
    <span className={TITLE[resolvedSize]}>
      {icon}
      {title}
    </span>
  );

  const classes = cn(
    'flex w-full min-w-0 flex-col',
    roomy ? BOX_LG_ROOMY : BOX[resolvedSize],
    current
      ? 'border border-line-strong border-dashed bg-ground text-ink-2'
      : isSelected
        ? 'border-edge border-select bg-lime-soft text-ink'
        : isDisabled
          ? 'border border-line bg-ground text-ink-3'
          : 'border border-line-strong bg-surface text-ink hover:bg-ground',
    className,
  );

  const content = (
    <>
      {aside ? (
        <span
          className={cn(
            'flex w-full justify-between gap-2',
            roomy && 'min-h-6',
            titleAside !== undefined && titleAside !== null ? 'items-baseline' : 'items-center',
          )}
        >
          {titleNode}
          {aside}
        </span>
      ) : roomy ? (
        <span className="flex min-h-6 w-full items-center">{titleNode}</span>
      ) : (
        titleNode
      )}
      {body === undefined || body === null ? null : (
        <span
          id={hasReason ? reasonId : undefined}
          className={cn(
            resolvedSize === 'lg' ? 'text-sm' : 'text-caption',
            current ? undefined : resolvedSize === 'lg' || isSelected ? 'text-ink-2' : 'text-ink-3',
          )}
        >
          {body}
        </span>
      )}
      {footer === undefined || footer === null ? null : (
        // Roomy: a flex row, so a 24px chip makes a 24px row (in a line of text it makes 24.5px).
        <span className={roomy ? 'flex' : 'mt-1'}>{footer}</span>
      )}
    </>
  );
  const describedBy = hasReason ? reasonId : undefined;

  if (inGroup) {
    return (
      // biome-ignore lint/a11y/useSemanticElements: a radio that holds a title, text and a chip has to be a button with role="radio"
      <button
        type="button"
        role="radio"
        aria-checked={isSelected}
        aria-label={ariaLabel}
        aria-describedby={describedBy}
        tabIndex={tabIndex}
        disabled={isDisabled}
        onClick={handleClick}
        className={classes}
      >
        {content}
      </button>
    );
  }
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      aria-label={ariaLabel}
      aria-describedby={describedBy}
      disabled={isDisabled}
      onClick={handleClick}
      className={classes}
    >
      {content}
    </button>
  );
}
