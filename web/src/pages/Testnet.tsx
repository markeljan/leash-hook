import { Page } from '../app/Page';
import { TestnetScreen } from '../features/testnet/TestnetScreen';
import { PageHeader } from '../ui';

/** Testnet tools: move the demo pool's price, get demo tokens, and see a rebalance happen. */
export function TestnetPage() {
  return (
    <Page>
      <PageHeader
        title="Testnet tools"
        intro="This pool lives on a test network with free demo tokens. Grab some, then push the price around and watch strategies react."
      />
      <TestnetScreen />
    </Page>
  );
}
