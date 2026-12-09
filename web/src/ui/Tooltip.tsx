import { Info } from 'lucide-react';
import { type ReactNode, useId } from 'react';
import { cn } from './cn';

export interface TooltipProps {
  /** The explainer. Keep it to one short sentence. */
  content: ReactNode;
  /** The thing being explained. Omit for a bare ⓘ icon. */
  children?: ReactNode;
  /** Accessible name of the bare ⓘ trigger. Default "More info". */
  label?: string;
  /** Which side the bubble opens on. Default 'top'. */
  side?: 'top' | 'bottom';
  className?: string;
}

/**
 * A hover / focus bubble for the one line a screen cannot do without. CSS only: it shows on
 * hover and on keyboard focus, and the text is also the trigger's accessible description.
 */
export function Tooltip({
  content,
  children,
  label = 'More info',
  side = 'top',
  className,
}: TooltipProps) {
  const id = useId();
  return (
    <span className={cn('group/tip relative inline-flex items-center align-middle', className)}>
      {children ?? null}
      <button
        type="button"
        aria-label={label}
        aria-describedby={id}
        className="ml-1 inline-flex size-5 flex-none items-center justify-center rounded-full text-ink-3 hover:text-ink focus-visible:text-ink"
      >
        <Info size={14} strokeWidth={2.2} aria-hidden="true" />
      </button>
      <span
        role="tooltip"
        id={id}
        className={cn(
          'pointer-events-none invisible absolute left-1/2 z-50 w-max max-w-64 -translate-x-1/2 rounded-control border border-line bg-ink px-3 py-2 text-left font-normal font-sans text-micro text-white normal-case tracking-normal opacity-0 shadow-sticker transition-opacity duration-150',
          'group-focus-within/tip:visible group-focus-within/tip:opacity-100 group-hover/tip:visible group-hover/tip:opacity-100',
          side === 'top' ? 'bottom-full mb-2' : 'top-full mt-2',
        )}
      >
        {content}
      </span>
    </span>
  );
}
