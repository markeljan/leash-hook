import { useCompare, useTelemetry } from '../../data';
import { useNetwork } from '../../hooks/useNetwork';
import { useSandbox } from '../../state';
import { Split, SplitMain, SplitSide } from '../../ui';
import { Results } from './Results';
import { RulesPanel } from './RulesPanel';

/**
 * Compare strategies: the rules on one side, their replay on the other. Read-only: one
 * `Backtester.compare` call through the app's own node, no wallet involved. The rules are the
 * shared sandbox, so the range on the Overview chart follows what is set here.
 */
export function CompareScreen() {
  const { manifest } = useNetwork();
  const sandbox = useSandbox();
  const telemetry = useTelemetry();
  const compare = useCompare();
  const spacing = manifest.demoPool.tickSpacing || 60;

  return (
    <Split>
      <SplitSide basis={380}>
        <RulesPanel
          sandbox={sandbox}
          validation={compare.validation}
          spacing={spacing}
          latestTick={telemetry.data?.latestTick ?? null}
          minWindow={compare.minWindow}
          maxWindow={compare.maxSafeWindow}
          displayWindow={compare.displayWindow}
          candidateCount={compare.candidates.length}
        />
      </SplitSide>
      <SplitMain>
        <Results
          view={compare.view}
          rows={compare.rows}
          isStale={compare.isPlaceholderData}
          validation={compare.validation}
          error={compare.error}
          onRetry={compare.refetch}
          candidateCount={compare.candidates.length}
        />
      </SplitMain>
    </Split>
  );
}
