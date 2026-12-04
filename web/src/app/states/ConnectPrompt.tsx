import type { ReactNode } from 'react';
import { Button, LoadingState, Notice, Skeleton } from '../../ui';
import { useWallet, type WalletStatus, type WalletUnavailableCode } from '../../wallet';

/** The design's sentence for what a wallet is for. Reading never needs one. */
export const CONNECT_EXPLANATION =
  'You can still explore prices, comparisons and positions. You only need a wallet to deposit or change a position.';

export interface ConnectPromptViewProps {
  status: WalletStatus;
  /** Why connecting is not possible (status 'unavailable'). */
  unavailableCode?: WalletUnavailableCode | null;
  unavailableReason?: string | null;
  /** Whether "Try again" can get out of 'unavailable'. */
  canRetry?: boolean;
  onConnect: () => void;
  onRetry: () => void;
  /** What connecting unlocks here, when the default sentence is too general. */
  children?: ReactNode;
  className?: string;
}

/**
 * "No wallet connected", for every wallet status. A block, not a gate: put it next to the part
 * that needs a wallet and leave everything that only reads on screen around it.
 */
export function ConnectPromptView({
  status,
  unavailableCode = null,
  unavailableReason = null,
  canRetry = false,
  onConnect,
  onRetry,
  children,
  className,
}: ConnectPromptViewProps) {
  if (status === 'connected') return null;

  if (status === 'loading') {
    // A session may be about to come back: no "no wallet" copy and no live button yet.
    return (
      <LoadingState label="Checking your wallet…" labelHidden className={className}>
        <Skeleton shape="tile" />
      </LoadingState>
    );
  }

  if (status === 'unavailable') {
    const noBrowserWallet = unavailableCode === 'no-browser-wallet';
    return (
      <Notice
        tone="info"
        announce="off"
        className={className}
        title={noBrowserWallet ? 'No browser wallet found.' : 'Wallet unavailable.'}
        actions={
          canRetry ? (
            <Button variant="plain" size="sm" onClick={onRetry}>
              Try again
            </Button>
          ) : undefined
        }
      >
        {noBrowserWallet ? (children ?? CONNECT_EXPLANATION) : unavailableReason}
      </Notice>
    );
  }

  return (
    <Notice
      tone="info"
      announce="off"
      className={className}
      title="No wallet connected."
      actions={
        <Button
          variant="main"
          size="sm"
          busy={status === 'connecting'}
          busyLabel="Waiting for wallet"
          onClick={onConnect}
        >
          Connect wallet
        </Button>
      }
    >
      {children ?? CONNECT_EXPLANATION}
    </Notice>
  );
}

export interface ConnectPromptProps {
  /** What connecting unlocks here, when the default sentence is too general. */
  children?: ReactNode;
  className?: string;
}

/** `ConnectPromptView` wired to the wallet. Renders nothing once a wallet is connected. */
export function ConnectPrompt({ children, className }: ConnectPromptProps) {
  const wallet = useWallet();
  return (
    <ConnectPromptView
      status={wallet.status}
      unavailableCode={wallet.unavailableCode}
      unavailableReason={wallet.unavailableReason}
      canRetry={wallet.canRetry}
      onConnect={() => void wallet.connect()}
      onRetry={() => void wallet.retry()}
      className={className}
    >
      {children}
    </ConnectPromptView>
  );
}
