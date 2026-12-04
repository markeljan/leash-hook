import { Page } from '../app/Page';
import { ContractsCard } from '../features/overview/ContractsCard';
import { Hero } from '../features/overview/Hero';
import { HowItWorks } from '../features/overview/HowItWorks';
import { PoolCard } from '../features/overview/PoolCard';
import { PositionsSummary } from '../features/overview/PositionsSummary';
import { Split, SplitMain, SplitSide } from '../ui';

/** Overview (route /): what Leash is, the live pool, and where to go next. Reads only. */
export function OverviewPage() {
  return (
    <Page gap={32}>
      <Hero />
      <HowItWorks />
      <Split>
        <SplitMain>
          <PoolCard />
        </SplitMain>
        <SplitSide basis={340} className="flex flex-col gap-6">
          <PositionsSummary />
          <ContractsCard />
        </SplitSide>
      </Split>
    </Page>
  );
}
