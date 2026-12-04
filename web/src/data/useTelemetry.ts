import { useNetwork } from '../hooks/useNetwork';
import { usePoolTelemetry } from '../hooks/usePoolTelemetry';

/**
 * Pool telemetry of the selected network: the last 64 closed-block observations, the average
 * (TWAP) tick, the observation count, the automatic-move queue length and `nextId`.
 * One shared query (key 'pool-telemetry'), polled every 15 seconds while the tab has focus.
 * Disabled (no data, not loading) while the network has no contracts.
 */
export function useTelemetry() {
  const { publicClient, manifest, isReady } = useNetwork();
  return usePoolTelemetry(publicClient, manifest, isReady);
}
