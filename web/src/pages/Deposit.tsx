import { Page } from '../app/Page';
import { DepositScreen } from '../features/deposit/DepositScreen';
import { PageHeader } from '../ui';

/** Open a position: five steps and a review, then approve as needed and deposit. */
export function DepositPage() {
  return (
    <Page>
      <PageHeader
        title="Open a position"
        intro="Five short steps. Your tokens stay in your own position, the strategy can only move the range, and you can change your mind at any time."
      />
      <DepositScreen />
    </Page>
  );
}
