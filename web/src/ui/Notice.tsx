import { Check, Info, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './cn';

export type NoticeTone =
  | 'info'
  | 'success'
  | 'success-strong'
  | 'warning'
  | 'error'
  | 'neutral'
  | 'note';

export interface NoticeProps {
  /**
   * info: cobalt-soft with an info icon. success: soft green with a check. success-strong: lime with an
   * ink edge, for the moments that matter. warning / error: soft fill with a "!" disc.
   * neutral: ground callout, no icon. note: sunken footnote panel with an info icon.
   */
  tone: NoticeTone;
  /** The lead sentence in weight 600: what happened, in plain words. */
  title?: ReactNode;
  /** The rest of the message. Text, or block content such as a plain KeyValueList. */
  children?: ReactNode;
  /** The contract error name, shown in mono after the message: "RateLimited". */
  code?: string;
  /** 'below' puts the code on its own line (lists of errors). Default 'inline'. */
  codePlacement?: 'inline' | 'below';
  /** Buttons or links. Under the text for success-strong, under the whole row otherwise. */
  actions?: ReactNode;
  /** Set false to drop the icon (the "not live yet" warning). Default true. */
  icon?: boolean;
  /**
   * How assistive tech hears about it when it appears: 'assertive' (role="alert"), 'polite'
   * (role="status") or 'off'. Default: assertive for error, polite for success and success-strong, off otherwise.
   */
  announce?: 'assertive' | 'polite' | 'off';
  /** Adds a dismiss button. */
  onDismiss?: () => void;
  /** Accessible name of the dismiss button. Default "Dismiss". */
  dismissLabel?: string;
  /**
   * 'roomy' is the larger padding some artboards draw: 16px all round for info, success, warning
   * and error (the States board's notices with a button under them; default 14px by 16px), and
   * 14px by 16px for neutral (the Testnet tools callout; default 12px by 14px). It changes nothing
   * for success-strong and note. Default 'default'.
   */
  padding?: 'default' | 'roomy';
  className?: string;
}

const BOX: Record<NoticeTone, string> = {
  info: 'rounded-tile bg-cobalt-soft text-ink',
  success: 'rounded-tile bg-positive-soft text-ink',
  'success-strong': 'rounded-choice border-edge border-ink bg-lime text-ink',
  warning: 'rounded-tile bg-warning-soft text-ink',
  error: 'rounded-tile bg-negative-soft text-ink',
  neutral: 'rounded-control bg-ground text-ink-2',
  note: 'rounded-choice bg-sunken text-ink-2',
};

/** Padding per tone: [default, roomy]. */
const PAD: Record<NoticeTone, readonly [string, string]> = {
  info: ['px-4 py-3.5', 'p-4'],
  success: ['px-4 py-3.5', 'p-4'],
  'success-strong': ['p-4', 'p-4'],
  warning: ['px-4 py-3.5', 'p-4'],
  error: ['px-4 py-3.5', 'p-4'],
  neutral: ['px-3.5 py-3', 'px-4 py-3.5'],
  note: ['p-5', 'p-5'],
};

function defaultAnnounce(tone: NoticeTone): 'assertive' | 'polite' | 'off' {
  if (tone === 'error') return 'assertive';
  if (tone === 'success' || tone === 'success-strong') return 'polite';
  return 'off';
}

function NoticeIcon({ tone }: { tone: NoticeTone }) {
  switch (tone) {
    case 'success':
      return (
        <span
          aria-hidden="true"
          className="inline-flex size-6 flex-none items-center justify-center rounded-full bg-positive text-white"
        >
          <Check size={13} strokeWidth={3.2} />
        </span>
      );
    case 'success-strong':
      return (
        <span
          aria-hidden="true"
          className="inline-flex size-7 flex-none items-center justify-center rounded-full bg-ink text-lime on-ink"
        >
          <Check size={14} strokeWidth={3.2} />
        </span>
      );
    case 'error':
    case 'warning':
      return (
        <span
          aria-hidden="true"
          className={cn(
            'inline-flex size-6 flex-none items-center justify-center rounded-full font-bold text-sm text-white',
            tone === 'error' ? 'bg-negative' : 'bg-warning',
          )}
        >
          !
        </span>
      );
    case 'info':
      return (
        <Info
          size={20}
          strokeWidth={2}
          aria-hidden="true"
          className="mt-px flex-none text-cobalt"
        />
      );
    case 'note':
      return (
        <Info size={20} strokeWidth={2} aria-hidden="true" className="mt-px flex-none text-ink-2" />
      );
    default:
      return null;
  }
}

/** A message block. Plain words first, the contract error name after it in mono. */
export function Notice({
  tone,
  title,
  children,
  code,
  codePlacement = 'inline',
  actions,
  icon = true,
  announce,
  onDismiss,
  dismissLabel = 'Dismiss',
  padding = 'default',
  className,
}: NoticeProps) {
  const live = announce ?? defaultAnnounce(tone);
  const resolvedRole = live === 'assertive' ? 'alert' : live === 'polite' ? 'status' : undefined;
  const showIcon = icon && tone !== 'neutral';
  const hasActions = actions !== undefined && actions !== null;
  const actionsInText = tone === 'success-strong';
  const codeTone = tone === 'neutral' || tone === 'note' ? 'text-ink-3' : 'text-ink-2';

  const text = (
    <div
      className={cn(
        'flex min-w-0 flex-auto flex-col text-sm',
        // The footnote panel is drawn on a 21px line (Compare), every other tone on 20px.
        tone === 'note' && 'leading-5.25',
        actionsInText ? 'gap-1.5' : 'gap-0.5',
      )}
    >
      <div className="text-pretty">
        {title === undefined || title === null ? null : (
          <span className="font-semibold">{title}</span>
        )}
        {title !== undefined && title !== null && children ? ' ' : null}
        {children}
        {code && codePlacement === 'inline' ? (
          <>
            {' '}
            <span className={cn('font-mono text-micro', codeTone)}>{code}</span>
          </>
        ) : null}
      </div>
      {code && codePlacement === 'below' ? (
        <span className="font-mono text-ink-3 text-micro">{code}</span>
      ) : null}
      {hasActions && actionsInText ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );

  const row = (
    <div className={cn('flex items-start', tone === 'note' ? 'gap-3.5' : 'gap-3')}>
      {showIcon ? <NoticeIcon tone={tone} /> : null}
      {text}
      {onDismiss ? (
        <button
          type="button"
          aria-label={dismissLabel}
          onClick={onDismiss}
          className="-my-2.5 -mr-2.5 relative inline-flex size-11 flex-none items-center justify-center rounded-full border-0 bg-transparent text-ink"
        >
          <X size={18} strokeWidth={2.2} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );

  return (
    <div
      role={resolvedRole}
      className={cn(
        BOX[tone],
        PAD[tone][padding === 'roomy' ? 1 : 0],
        hasActions && !actionsInText && 'flex flex-col gap-3',
        className,
      )}
    >
      {row}
      {hasActions && !actionsInText ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}
