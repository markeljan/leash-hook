import { LoadingView, NetworkUnreachable } from '../../app/states';
import { useTelemetry } from '../../data';
import { useNetwork } from '../../hooks/useNetwork';
import { isUnichainChain } from '../../lib/chains';
import { useSandboxRange } from '../../state';
import { Card } from '../../ui';
import { PriceChart } from '../chart/PriceChart';

/**
 * The pool's recorded prices, read-only, so a swap made above can be seen landing. The same
 * chart as on Overview, against the range being compared there.
 */
export function PriceHistoryCard() {
  const { chainId } = useNetwork();
  const telemetry = useTelemetry();
  const range = useSandboxRange();
  const data = telemetry.data;

  return (
    <Card padding={28} className="flex flex-col gap-5" aria-label="Price history">
      {data === undefined ? (
        // Nothing to show yet: either the node did not answer, or the first read is on its way.
        telemetry.isError ? (
          <NetworkUnreachable />
        ) : (
          <LoadingView label="Reading prices from the chain…" />
        )
      ) : (
        // Data stays on screen while it refreshes, and when a later refresh fails.
        <PriceChart
          level={2}
          observations={data.observations}
          observationCount={data.observationCount}
          twapTick={data.twapTick}
          hasTwap={data.hasTwap}
          rangeLower={range.tickLower}
          rangeUpper={range.tickUpper}
          isUnichain={isUnichainChain(chainId)}
          resetKey={chainId}
        />
      )}
    </Card>
  );
}
