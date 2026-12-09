import { Page } from '../app/Page';
import { DepositScreen } from '../features/deposit/DepositScreen';
import { PageHeader } from '../ui';

/** Open a position: five steps and a review, then approve as needed and deposit. */
export function DepositPage() {
  return (
    <Page>
      <PageHeader
        title="Open a position"
        intro="Your tokens stay yours. The strategy only moves the range."
      />
      <DepositScreen />
    </Page>
  );
}
