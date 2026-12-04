import type { ReactNode } from 'react';
import { explorerTxUrl } from '../../lib/format';
import { Notice } from '../../ui';

/**
 * Class for a link inside a success message ("View position"): ink, weight 600, underlined.
 * The text is 20px tall as drawn; the invisible `after` box makes the target 44px.
 */
export const successLinkClass =
  "relative font-semibold text-ink after:absolute after:inset-x-0 after:-inset-y-3 after:content-['']";

export interface TxSuccessProps {
  /** What happened, in plain words: "Position #4 is open with TrailingRange." */
  title: ReactNode;
  /** The rest of the message: "Automatic moves are on." */
  children?: ReactNode;
  /**
   * 'strong' (lime) for the moments that matter, such as a position opened. 'routine' (soft
   * green) for everyday confirmations. Default 'routine'.
   */
  tone?: 'strong' | 'routine';
  /** The transaction: `tx.state.hash`. Linked to the explorer when `explorerUrl` is set. */
  hash?: string | null;
  /** `manifest.explorerUrl`. Local Anvil has none: then there is no link. */
  explorerUrl?: string;
  /** The next step: a `Link` (use `successLinkClass`) or a small button. */
  action?: ReactNode;
  onDismiss?: () => void;
  className?: string;
}

/** "It worked": what happened, the explorer link and the next step. Announced politely. */
export function TxSuccess({
  title,
  children,
  tone = 'routine',
  hash,
  explorerUrl,
  action,
  onDismiss,
  className,
}: TxSuccessProps) {
  const link = explorerTxUrl(explorerUrl, hash ?? undefined);
  const hasActions = Boolean(action) || link !== null;
  return (
    <Notice
      tone={tone === 'strong' ? 'success-strong' : 'success'}
      title={title}
      onDismiss={onDismiss}
      dismissLabel="Dismiss message"
      className={className}
      actions={
        hasActions ? (
          <>
            {action}
            {link ? (
              <a href={link} target="_blank" rel="noreferrer" className={successLinkClass}>
                View transaction<span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : null}
          </>
        ) : undefined
      }
    >
      {children}
    </Notice>
  );
}
