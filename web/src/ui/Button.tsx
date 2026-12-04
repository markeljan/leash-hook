import type { ComponentProps, MouseEvent, ReactNode } from 'react';
import { cn } from './cn';
import { Spinner } from './Spinner';

export type ButtonVariant =
  | 'main'
  | 'strong'
  | 'outline'
  | 'plain'
  | 'quiet'
  | 'soft'
  | 'ghost'
  | 'danger'
  | 'danger-solid'
  | 'on-ink'
  | 'on-ink-outline';

export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonStyleOptions {
  /** Default 'plain'. */
  variant?: ButtonVariant;
  /** sm 44px, md 48px, lg 52px (56px for `main`). Default: 'lg' for main, 'on-ink' and 'on-ink-outline', 'sm' for soft, otherwise 'md'. */
  size?: ButtonSize;
  /** Stretch to the width of the parent. */
  fullWidth?: boolean;
  /** 'sm' gives a 14px label (toolbar buttons such as "Refresh" and "Clear pins"). `soft` uses it by default. */
  labelSize?: 'sm' | 'default';
  /** Disabled look: sunken fill, line border, ink-3 text. */
  disabled?: boolean;
  /** Busy keeps the variant colours and shows the progress cursor. */
  busy?: boolean;
  /**
   * 'start' puts the icon and label at the left edge instead of the middle: a full-width row in a
   * menu or a list. Default 'center'.
   */
  align?: 'center' | 'start';
  /**
   * 'roomy' adds 2px to each side: 22px on a strong or danger-solid button and 18px on a plain
   * one, as the Network settings and dialogs boards draw their 48px buttons (the design system
   * board draws 20 and 16, the default). Every other variant gains the same 2px a side, except
   * quiet and soft, which do not change.
   */
  padding?: 'default' | 'roomy';
}

const BASE = 'inline-flex items-center gap-2 border-solid py-2 no-underline select-none';
const ALIGN: Record<NonNullable<ButtonStyleOptions['align']>, string> = {
  center: 'justify-center text-center',
  start: 'justify-start text-left',
};

/** Fill, border and text colour per variant (enabled state). Hover is not drawn in the design; these are quiet additions. */
const VARIANT: Record<ButtonVariant, string> = {
  main: 'border-edge border-ink bg-lime text-ink font-semibold shadow-sticker not-disabled:active:translate-y-0.75 not-disabled:active:bg-lime-pressed not-disabled:active:shadow-none data-pressed:translate-y-0.75 data-pressed:bg-lime-pressed data-pressed:shadow-none',
  strong: 'border-edge border-ink bg-ink text-white font-semibold hover:bg-ink-2',
  outline: 'border-edge border-ink bg-surface text-ink font-semibold hover:bg-ground',
  plain: 'border border-line-strong bg-surface text-ink font-medium hover:bg-ground',
  quiet: 'border-0 bg-transparent text-cobalt font-semibold hover:text-cobalt-hover',
  soft: 'border border-cobalt-line bg-cobalt-soft text-cobalt font-semibold hover:border-cobalt',
  ghost: 'border-0 bg-transparent text-ink font-semibold hover:bg-ground',
  danger:
    'border border-negative-line bg-surface text-negative font-semibold hover:bg-negative-soft',
  'danger-solid': 'border-edge border-negative bg-negative text-white font-semibold',
  'on-ink': 'border-0 bg-lime text-ink font-semibold hover:bg-lime-pressed',
  'on-ink-outline':
    'border-edge border-white bg-transparent text-white font-semibold hover:border-lime',
};

const DISABLED = 'border border-line bg-sunken text-ink-3 font-semibold cursor-not-allowed';

/** Height and radius. The large main button is 56px, every other large button 52px. */
const BOX: Record<ButtonSize, string> = {
  sm: 'min-h-11 rounded-control',
  md: 'min-h-12 rounded-control',
  lg: 'min-h-13 rounded-tile',
};
const BOX_MAIN_LG = 'min-h-14 rounded-tile';

const LABEL: Record<ButtonSize, string> = {
  sm: 'text-body',
  md: 'text-body',
  lg: 'text-control',
};

type PadGroup = 'wide' | 'regular' | 'quiet' | 'soft' | 'main' | 'ink';

const PAD_GROUP: Record<ButtonVariant, PadGroup> = {
  main: 'main',
  strong: 'wide',
  outline: 'wide',
  'danger-solid': 'wide',
  plain: 'regular',
  ghost: 'regular',
  danger: 'regular',
  quiet: 'quiet',
  soft: 'soft',
  'on-ink': 'ink',
  'on-ink-outline': 'ink',
};

/** Horizontal padding: 18 / 20 / 20 for the heavy buttons, 16 for the light ones, 10 for quiet. */
const PAD: Record<PadGroup, Record<ButtonSize, string>> = {
  main: { sm: 'px-4.5', md: 'px-5', lg: 'px-6.5' },
  wide: { sm: 'px-4.5', md: 'px-5', lg: 'px-5' },
  regular: { sm: 'px-4', md: 'px-4', lg: 'px-5' },
  quiet: { sm: 'px-2.5', md: 'px-2.5', lg: 'px-2.5' },
  soft: { sm: 'px-3.5', md: 'px-3.5', lg: 'px-4' },
  ink: { sm: 'px-4.5', md: 'px-5', lg: 'px-5.5' },
};

/** The same groups with 2px more on each side (`padding: 'roomy'`). */
const PAD_ROOMY: Record<PadGroup, Record<ButtonSize, string>> = {
  main: { sm: 'px-5', md: 'px-5.5', lg: 'px-7' },
  wide: { sm: 'px-5', md: 'px-5.5', lg: 'px-5.5' },
  regular: { sm: 'px-4.5', md: 'px-4.5', lg: 'px-5.5' },
  quiet: PAD.quiet,
  soft: PAD.soft,
  ink: { sm: 'px-5', md: 'px-5.5', lg: 'px-6' },
};

function defaultSize(variant: ButtonVariant): ButtonSize {
  if (variant === 'main' || variant === 'on-ink' || variant === 'on-ink-outline') return 'lg';
  if (variant === 'soft') return 'sm';
  return 'md';
}

/**
 * The class string of a button. Use it on a router `<Link>` (or any element) that has to look
 * like a button; use `<Button>` everywhere else.
 */
export function buttonClass({
  variant = 'plain',
  size,
  fullWidth = false,
  labelSize,
  disabled = false,
  busy = false,
  align = 'center',
  padding = 'default',
}: ButtonStyleOptions = {}): string {
  const resolved = size ?? defaultSize(variant);
  const isMainLarge = variant === 'main' && resolved === 'lg';
  const smallLabel = labelSize === 'sm' || (variant === 'soft' && labelSize === undefined);
  const group = PAD_GROUP[variant];
  // A disabled strong, outline or danger-solid button is drawn with the lighter 16px padding.
  let pad = (padding === 'roomy' ? PAD_ROOMY : PAD)[
    disabled && group === 'wide' ? 'regular' : group
  ][resolved];
  // The full-width main button is drawn with 22px side padding.
  if (isMainLarge && fullWidth) pad = 'px-5.5';
  return cn(
    BASE,
    ALIGN[align],
    isMainLarge ? BOX_MAIN_LG : BOX[resolved],
    smallLabel ? 'text-sm' : isMainLarge ? 'text-lead' : LABEL[resolved],
    pad,
    disabled ? DISABLED : VARIANT[variant],
    busy && !disabled && 'cursor-progress',
    fullWidth && 'w-full',
  );
}

interface ButtonOwnProps extends Omit<ButtonStyleOptions, 'disabled'> {
  /** Icon before the label (16 to 18px, aria-hidden). */
  iconStart?: ReactNode;
  /** Icon after the label. */
  iconEnd?: ReactNode;
  /** Shows the spinner, sets aria-busy and ignores clicks. The button keeps its colours and its focus. */
  busy?: boolean;
  /** Replaces the label while busy, for example "Waiting for wallet". */
  busyLabel?: ReactNode;
  /** When set, the button is disabled and this text replaces the label, so the button says why. */
  disabledReason?: ReactNode;
  disabled?: boolean;
  children?: ReactNode;
}

type NativeButtonProps = Omit<ComponentProps<'button'>, keyof ButtonOwnProps | 'href'>;
type NativeAnchorProps = Omit<ComponentProps<'a'>, keyof ButtonOwnProps | 'href'>;

export type ButtonProps =
  | (ButtonOwnProps & NativeButtonProps & { href?: undefined })
  | (ButtonOwnProps & NativeAnchorProps & { href: string });

function spinnerClass(variant: ButtonVariant): string | undefined {
  return variant === 'strong' ? 'text-lime' : undefined;
}

/**
 * Button. With `href` it renders an `<a>` that looks the same.
 * `className` is for layout only (margin, width, alignment); never restyle the button with it.
 */
export function Button(props: ButtonProps) {
  const {
    variant = 'plain',
    size,
    fullWidth,
    labelSize,
    iconStart,
    iconEnd,
    busy = false,
    busyLabel,
    disabledReason,
    disabled = false,
    align,
    padding,
    children,
    className,
    ...rest
  } = props;

  const hasReason =
    disabledReason !== undefined && disabledReason !== null && disabledReason !== false;
  const isDisabled = disabled || hasReason;
  const classes = cn(
    buttonClass({
      variant,
      size,
      fullWidth,
      labelSize,
      disabled: isDisabled,
      busy,
      align,
      padding,
    }),
    busy && !isDisabled && 'gap-2.5',
    className,
  );
  const label = hasReason ? disabledReason : busy && busyLabel !== undefined ? busyLabel : children;
  const content = (
    <>
      {busy && !isDisabled ? <Spinner className={spinnerClass(variant)} /> : iconStart}
      {label}
      {iconEnd}
    </>
  );

  if (rest.href !== undefined) {
    const { href, onClick, role, ...anchorRest } = rest;
    const blocked = isDisabled || busy;
    return (
      <a
        {...anchorRest}
        href={blocked ? undefined : href}
        // A blocked link has no href, so it needs a role to stay a link; one passed in (a
        // "menuitem" in a menu) always wins.
        role={role ?? (blocked ? 'link' : undefined)}
        aria-disabled={blocked ? true : undefined}
        aria-busy={busy ? true : undefined}
        className={classes}
        onClick={(event: MouseEvent<HTMLAnchorElement>) => {
          if (blocked) {
            event.preventDefault();
            return;
          }
          onClick?.(event);
        }}
      >
        {content}
      </a>
    );
  }

  const { onClick, type, ...buttonRest } = rest;
  return (
    <button
      {...buttonRest}
      type={type ?? 'button'}
      disabled={isDisabled}
      aria-disabled={busy && !isDisabled ? true : undefined}
      aria-busy={busy ? true : undefined}
      className={classes}
      onClick={(event: MouseEvent<HTMLButtonElement>) => {
        if (busy) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
    >
      {content}
    </button>
  );
}

export interface IconButtonProps extends Omit<ComponentProps<'button'>, 'children' | 'aria-label'> {
  /** The accessible name. Required: the button shows an icon only. */
  label: string;
  /** The icon (18px, aria-hidden). */
  children: ReactNode;
  /** 'ground' is the dialog close button. 'plain' has no fill until hovered. */
  tone?: 'ground' | 'plain';
}

/** A 44px round icon button (dialog close, toast dismiss). */
export function IconButton({
  label,
  children,
  tone = 'ground',
  className,
  type,
  ...rest
}: IconButtonProps) {
  return (
    <button
      {...rest}
      type={type ?? 'button'}
      aria-label={label}
      className={cn(
        'inline-flex size-11 flex-none items-center justify-center rounded-full border-0 text-ink',
        tone === 'ground' ? 'bg-ground hover:bg-sunken' : 'bg-transparent hover:bg-ground',
        className,
      )}
    >
      {children}
    </button>
  );
}
