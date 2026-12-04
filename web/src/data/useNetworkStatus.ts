import { useNetwork } from '../hooks/useNetwork';
import { useTelemetry } from './useTelemetry';

export type NetworkStatusKind = 'live' | 'not-deployed' | 'offline';

export interface NetworkStatus {
  kind: NetworkStatusKind;
  /** Chip and dot tone. */
  tone: 'positive' | 'warning' | 'negative';
  /** "Live on-chain", "Not deployed yet" or "Network offline". */
  label: string;
}

const LIVE: NetworkStatus = { kind: 'live', tone: 'positive', label: 'Live on-chain' };
const NOT_DEPLOYED: NetworkStatus = {
  kind: 'not-deployed',
  tone: 'warning',
  label: 'Not deployed yet',
};
const OFFLINE: NetworkStatus = { kind: 'offline', tone: 'negative', label: 'Network offline' };

/**
 * The three-way status of the selected network, as the old header showed it: no contracts,
 * the node not answering (the telemetry query is in error), or live.
 */
export function useNetworkStatus(): NetworkStatus {
  const { isReady } = useNetwork();
  const telemetry = useTelemetry();
  if (!isReady) return NOT_DEPLOYED;
  if (telemetry.isError) return OFFLINE;
  return LIVE;
}
