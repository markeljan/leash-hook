import { Shield } from 'lucide-react';
import { Page } from '../app/Page';
import { CompareScreen } from '../features/compare/CompareScreen';
import { Chip, PageHeader } from '../ui';

/** Compare strategies: replay the pool's history under your rules. Read-only, no wallet. */
export function ComparePage() {
  return (
    <Page>
      <PageHeader
        title="Compare strategies"
        intro="Replay real pool history under your rules."
        aside={
          <Chip
            tone="info"
            size="lg"
            icon={<Shield size={16} strokeWidth={2} aria-hidden="true" />}
          >
            No wallet needed
          </Chip>
        }
      />
      <CompareScreen />
    </Page>
  );
}
