import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { SpotOffline } from '../../art';
import { refreshAll } from '../../data';
import { Button, buttonClass, EmptyState } from '../../ui';

export interface NetworkUnreachableViewProps {
  onRetry: () => void;
  /** True while the retry is on its way. */
  retrying?: boolean;
  /** Heading level of the title. Default 2. */
  level?: 2 | 3;
  /**
   * The link "Use another node" (to Network settings). Default true. Pass false where it would
   * point at the page it is on.
   */
  settingsLink?: boolean;
  className?: string;
}

/** "Cannot reach the network": the node did not answer. */
export function NetworkUnreachableView({
  onRetry,
  retrying = false,
  level,
  settingsLink = true,
  className,
}: NetworkUnreachableViewProps) {
  return (
    <EmptyState
      art={<SpotOffline cropped />}
      title="The line went quiet"
      level={level}
      className={className}
      actions={
        <>
          <Button
            variant="strong"
            size="sm"
            busy={retrying}
            busyLabel="Trying again"
            onClick={onRetry}
          >
            Try again
          </Button>
          {settingsLink ? (
            <Link to="/settings" className={buttonClass({ variant: 'plain', size: 'sm' })}>
              Use another node
            </Link>
          ) : null}
        </>
      }
    >
      The node did not answer, so prices may be out of date. Your positions are safe on-chain.
    </EmptyState>
  );
}

export interface NetworkUnreachableProps {
  /**
   * What "Try again" does. Default: `refreshAll()`, which refetches every query on screen.
   * A returned promise keeps the button busy until it settles.
   */
  onRetry?: () => unknown;
  level?: 2 | 3;
  /** The link "Use another node". Default true; Network settings itself passes false. */
  settingsLink?: boolean;
  className?: string;
}

/** `NetworkUnreachableView` wired to the data layer's refresh. */
export function NetworkUnreachable({
  onRetry,
  level,
  settingsLink,
  className,
}: NetworkUnreachableProps) {
  const [retrying, setRetrying] = useState(false);

  function retry() {
    if (retrying) return;
    setRetrying(true);
    const done = () => setRetrying(false);
    void Promise.resolve(onRetry ? onRetry() : refreshAll()).then(done, done);
  }

  return (
    <NetworkUnreachableView
      onRetry={retry}
      retrying={retrying}
      level={level}
      settingsLink={settingsLink}
      className={className}
    />
  );
}
