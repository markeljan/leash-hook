import { Page } from '../app/Page';
import { FeeVault } from '../features/positions/FeeVault';
import { LookupForm } from '../features/positions/LookupForm';
import { PositionsBoard } from '../features/positions/PositionsBoard';
import { useNetwork } from '../hooks/useNetwork';
import { pinScopeOf } from '../state';
import { PageHeader } from '../ui';

/**
 * My positions: yours first, then pinned ones, or the first live positions of the pool when
 * there is nothing else. Anyone can rebalance a position; only its owner can change it.
 */
export function PositionsPage() {
  const { manifest } = useNetwork();
  // Keyed by network and hook: changing either clears the lookup and closes any dialog.
  const scope = pinScopeOf(manifest);

  return (
    <Page gap={24}>
      <PageHeader
        title="My positions"
        maxWidth={640}
        intro="Yours come first. You can also look up any position by its number and rebalance it, even if it is not yours."
        aside={<LookupForm key={scope} scope={scope} />}
      />
      <PositionsBoard key={scope} scope={scope} />
      <FeeVault />
    </Page>
  );
}
