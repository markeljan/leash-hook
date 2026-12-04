import { Link } from '@tanstack/react-router';
import { NotDeployed } from '../../app/states';
import { useNetwork } from '../../hooks/useNetwork';
import { Notice, Split, SplitMain, SplitSide } from '../../ui';
import { FaucetCard } from './FaucetCard';
import { MovePriceCard } from './MovePriceCard';
import { toolsStatusOf } from './model';
import { PriceHistoryCard } from './PriceHistoryCard';
import { RebalanceTip } from './RebalanceTip';

/**
 * Everything under the page header of "Testnet tools". The tools mint demo tokens and push a
 * demo pool around, so they are offered only where the network has them; anywhere else the
 * screen says so instead of showing controls that cannot work.
 */
export function TestnetScreen() {
  const { isReady, isTestnet, chainName } = useNetwork();
  const status = toolsStatusOf(isReady, isTestnet);

  if (status === 'not-deployed') return <NotDeployed />;

  if (status === 'not-testnet') {
    return (
      <Notice
        tone="info"
        title={`${chainName} is not a test network.`}
        announce="off"
        actions={
          <Link to="/settings" className="inline-flex min-h-11 items-center font-medium">
            Network settings
          </Link>
        }
      >
        These tools mint free demo tokens and push a demo pool around, so they only work on a test
        network. Pick one in Network settings.
      </Notice>
    );
  }

  return (
    <Split>
      <SplitMain className="flex flex-col gap-6">
        <MovePriceCard />
        <PriceHistoryCard />
      </SplitMain>
      <SplitSide basis={360} className="flex flex-col gap-6">
        <FaucetCard />
        <RebalanceTip />
      </SplitSide>
    </Split>
  );
}
