import type { ReactNode } from 'react';
import { ConnectPrompt } from './ConnectPrompt';
import { WrongNetwork } from './WrongNetwork';

export interface WalletReadinessNoticeProps {
  /** What connecting unlocks here (passed to `ConnectPrompt`). */
  children?: ReactNode;
  className?: string;
}

/**
 * Whatever stands between the wallet and an action, or nothing: `ConnectPrompt` until a
 * wallet is connected, `WrongNetwork` while it is on another chain. Put it next to the part
 * of a screen that sends transactions.
 */
export function WalletReadinessNotice({ children, className }: WalletReadinessNoticeProps) {
  return (
    <>
      <ConnectPrompt className={className}>{children}</ConnectPrompt>
      <WrongNetwork className={className} />
    </>
  );
}
