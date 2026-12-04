import { useNetwork } from '../../hooks/useNetwork';
import { Button, cn, Notice } from '../../ui';
import { useWallet } from '../../wallet';

export interface WrongNetworkViewProps {
  /** The chain the wallet is on. */
  walletChainId: number | undefined;
  /** The app's network, by name. */
  chainName: string;
  /** True while the wallet is being asked to switch. */
  isSwitching?: boolean;
  onSwitch: () => void;
  /** The "Reading still works" line under the notice. Default true. */
  footnote?: boolean;
  className?: string;
}

/** "Wallet on the wrong network": names both chains and offers the switch. */
export function WrongNetworkView({
  walletChainId,
  chainName,
  isSwitching = false,
  onSwitch,
  footnote = true,
  className,
}: WrongNetworkViewProps) {
  return (
    <div className={cn('flex flex-col gap-3.5', className)}>
      <Notice
        tone="warning"
        announce="off"
        // Drawn with 16px all round in this state (the default warning is 14px by 16px).
        padding="roomy"
        title={
          walletChainId === undefined
            ? 'Your wallet is on another network.'
            : `Your wallet is on chain ${walletChainId}.`
        }
        actions={
          <Button
            variant="strong"
            size="sm"
            busy={isSwitching}
            busyLabel="Waiting for wallet"
            onClick={onSwitch}
          >
            Switch to {chainName}
          </Button>
        }
      >
        This pool lives on {chainName}, so nothing can be sent until you switch.
      </Notice>
      {footnote ? (
        <p className="text-caption text-ink-3">Reading still works. Only actions are held back.</p>
      ) : null}
    </div>
  );
}

export interface WrongNetworkProps {
  footnote?: boolean;
  className?: string;
}

/**
 * `WrongNetworkView` wired to the wallet and the app's network. Renders nothing unless a
 * connected wallet is on another chain than the app.
 */
export function WrongNetwork({ footnote, className }: WrongNetworkProps) {
  const wallet = useWallet();
  const { chainId, chainName } = useNetwork();
  if (!wallet.isConnected || wallet.chainId === chainId) return null;
  return (
    <WrongNetworkView
      walletChainId={wallet.chainId}
      chainName={chainName}
      isSwitching={wallet.isSwitchingChain}
      onSwitch={() => void wallet.switchChain(chainId)}
      footnote={footnote}
      className={className}
    />
  );
}
