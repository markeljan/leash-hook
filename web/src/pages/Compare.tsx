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
        intro="Replay this pool's real price history under your rules and see how each strategy would have done against leaving your range alone."
        aside={
          <Chip
            tone="info"
            size="lg"
            icon={<Shield size={16} strokeWidth={2} aria-hidden="true" />}
          >
            Free and read-only. No wallet needed.
          </Chip>
        }
      />
      <CompareScreen />
    </Page>
  );
}
