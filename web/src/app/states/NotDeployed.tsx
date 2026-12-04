import { Link } from '@tanstack/react-router';
import { useNetwork } from '../../hooks/useNetwork';
import { Button, buttonClass, Notice } from '../../ui';

export interface NotDeployedViewProps {
  /** The app's network, by name. */
  chainName: string;
  /** Another network that has contracts, by name. Leave out when there is none. */
  fallbackName?: string;
  onUseFallback?: () => void;
  /**
   * The link "Network settings". Default true. Pass false where it would point at the page it
   * is on (Network settings itself).
   */
  settingsLink?: boolean;
  className?: string;
}

/** "Network not deployed": the app's network has no contracts yet. */
export function NotDeployedView({
  chainName,
  fallbackName,
  onUseFallback,
  settingsLink = true,
  className,
}: NotDeployedViewProps) {
  const hasFallback = Boolean(fallbackName && onUseFallback);
  return (
    <Notice
      tone="warning"
      icon={false}
      announce="off"
      // Drawn with 16px all round in this state (the default warning is 14px by 16px).
      padding="roomy"
      className={className}
      title={`${chainName} is not live yet.`}
      // No empty action row when there is neither a network to fall back to nor the link.
      actions={
        hasFallback || settingsLink ? (
          <>
            {hasFallback ? (
              <Button variant="strong" size="sm" onClick={onUseFallback}>
                Use {fallbackName}
              </Button>
            ) : null}
            {settingsLink ? (
              <Link to="/settings" className={buttonClass({ variant: 'plain', size: 'sm' })}>
                Network settings
              </Link>
            ) : null}
          </>
        ) : undefined
      }
    >
      The contracts are tested and ready to deploy. Until then, everything works on the testnet.
    </Notice>
  );
}

export interface NotDeployedProps {
  /** The link "Network settings". Default true; Network settings itself passes false. */
  settingsLink?: boolean;
  className?: string;
}

/**
 * `NotDeployedView` wired to the app's network. Renders nothing on a network that has
 * contracts. "Use …" changes the app's network only; it never asks the wallet to follow.
 */
export function NotDeployed({ settingsLink, className }: NotDeployedProps) {
  const { isReady, chainName, chainNameOf, fallbackChainId, setChainId } = useNetwork();
  if (isReady) return null;
  return (
    <NotDeployedView
      chainName={chainName}
      fallbackName={fallbackChainId === undefined ? undefined : chainNameOf(fallbackChainId)}
      onUseFallback={fallbackChainId === undefined ? undefined : () => setChainId(fallbackChainId)}
      settingsLink={settingsLink}
      className={className}
    />
  );
}
