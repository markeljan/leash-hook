import { Page } from '../app/Page';
import { InEffectCard } from '../features/settings/InEffectCard';
import { NetworkCard } from '../features/settings/NetworkCard';
import { OverrideCard } from '../features/settings/OverrideCard';
import { PageHeader } from '../ui';

/**
 * Network settings: choose the app's network, give a network your own node and contracts,
 * and see what is in effect. Nothing here is sent to a contract.
 */
export function SettingsPage() {
  return (
    <Page gap={24} width="narrow" footer={false}>
      <PageHeader
        title="Network settings"
        maxWidth={720}
        intro="Choose which network the app reads from. Most people never need anything below the first card."
      />
      <NetworkCard />
      <OverrideCard />
      <InEffectCard />
    </Page>
  );
}
