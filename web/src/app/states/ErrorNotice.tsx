import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useNetwork } from '../../hooks/useNetwork';
import { describeError, type PlainError, type PlainErrorKind } from '../../lib/errors';
import { Button, buttonClass, cn, Notice, type NoticeTone } from '../../ui';
import { useWallet } from '../../wallet';

/** A cancelled prompt is not a fault; a pre-check that names its way out is a warning. */
function toneOf(kind: PlainErrorKind): NoticeTone {
  if (kind === 'rejected') return 'info';
  if (kind === 'wrong-network' || kind === 'not-connected' || kind === 'not-ready') {
    return 'warning';
  }
  return 'error';
}

export interface ErrorNoticeProps {
  /** Anything thrown (a viem error, a wallet error, an Error) or a `PlainError`. */
  error: unknown;
  /** The way to try again: usually a small `Button`. */
  retry?: ReactNode;
  onDismiss?: () => void;
  /**
   * 'notice' is the message block next to an action. 'row' is the ruled line of the design's
   * list, for several messages under each other (no box, no announcement). Default 'notice'.
   */
  variant?: 'notice' | 'row';
  className?: string;
}

/**
 * "It did not work, in plain words": the lead sentence, the way out, and the contract term in
 * mono underneath. Every error goes through `describeError`, the app's one decoder.
 */
export function ErrorNotice({
  error,
  retry,
  onDismiss,
  variant = 'notice',
  className,
}: ErrorNoticeProps) {
  const plain = describeError(error);
  const hasRetry = retry !== undefined && retry !== null && retry !== false;

  if (variant === 'row') {
    return (
      <div className={cn('flex flex-col gap-0.5 border-line border-t py-2.5 text-sm', className)}>
        <span className="break-words">
          <span className="font-semibold">{plain.title}</span>
          {plain.detail ? ` ${plain.detail}` : null}
        </span>
        {plain.code ? (
          <span className="font-mono text-ink-3 text-micro leading-5">{plain.code}</span>
        ) : null}
        {hasRetry ? <div className="flex flex-wrap items-center gap-2 pt-1.5">{retry}</div> : null}
      </div>
    );
  }

  const tone = toneOf(plain.kind);
  return (
    <Notice
      tone={tone}
      // The user's own "no" is told calmly; everything else interrupts.
      announce={tone === 'info' ? 'polite' : 'assertive'}
      title={plain.title}
      code={plain.code ?? undefined}
      codePlacement="below"
      actions={hasRetry ? retry : undefined}
      onDismiss={onDismiss}
      dismissLabel="Dismiss message"
      className={className}
    >
      {plain.detail ? <span className="break-words">{plain.detail}</span> : null}
    </Notice>
  );
}

export interface TxErrorProps {
  /** `useTransaction(channel).state.error`. Renders nothing while it is null. */
  error: PlainError | null | undefined;
  /** The way to try again: usually a small `Button` that starts the run again. */
  retry?: ReactNode;
  /** `tx.reset`. */
  onDismiss?: () => void;
  className?: string;
}

/**
 * A failed run, next to the action that started it. Adds the way out the error names: the
 * wallet switch for a wrong network, "Connect wallet" for no wallet, Network settings for a
 * network without contracts or a node that does not answer.
 */
export function TxError({ error, retry, onDismiss, className }: TxErrorProps) {
  const wallet = useWallet();
  const { chainId, chainName } = useNetwork();
  if (!error) return null;

  let wayOut: ReactNode = null;
  if (error.kind === 'wrong-network') {
    wayOut = (
      <Button
        variant="strong"
        size="sm"
        busy={wallet.isSwitchingChain}
        busyLabel="Waiting for wallet"
        onClick={() => void wallet.switchChain(chainId)}
      >
        Switch to {chainName}
      </Button>
    );
  } else if (error.kind === 'not-connected') {
    if (wallet.status === 'disconnected' || wallet.status === 'connecting') {
      wayOut = (
        <Button
          variant="main"
          size="sm"
          busy={wallet.status === 'connecting'}
          busyLabel="Waiting for wallet"
          onClick={() => void wallet.connect()}
        >
          Connect wallet
        </Button>
      );
    }
  } else if (error.kind === 'not-ready' || error.kind === 'network') {
    wayOut = (
      <Link to="/settings" className={buttonClass({ variant: 'plain', size: 'sm' })}>
        Network settings
      </Link>
    );
  }

  const hasRetry = retry !== undefined && retry !== null && retry !== false;
  return (
    <ErrorNotice
      error={error}
      onDismiss={onDismiss}
      className={className}
      retry={
        wayOut || hasRetry ? (
          <>
            {wayOut}
            {retry}
          </>
        ) : undefined
      }
    />
  );
}
