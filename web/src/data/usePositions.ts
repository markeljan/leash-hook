import { useQuery } from '@tanstack/react-query';
import { useNetwork } from '../hooks/useNetwork';
import { pinScopeOf, usePinnedIds } from '../state';
import { useWallet } from '../wallet';
import { queryKeys } from './keys';
import { fetchPositions, type PositionsData } from './positions';
import { useTelemetry } from './useTelemetry';

/** Index of `nextId` in the positions query key (see keys.ts). */
const NEXT_ID_KEY_INDEX = 6;

/** True when two positions keys differ in `nextId` only (somebody opened a position). */
function onlyNextIdChanged(previous: readonly unknown[] | undefined, next: readonly unknown[]) {
  if (!previous || previous.length !== next.length) return false;
  return next.every(
    (part, index) =>
      index === NEXT_ID_KEY_INDEX || JSON.stringify(part) === JSON.stringify(previous[index]),
  );
}

/**
 * The positions to show: the connected wallet's own (within the first 50 ids), every pinned
 * id, or, with nothing owned and nothing pinned, the first three live positions read-only
 * (`showingDemoFallback`). Also the quick-pick pills for the first five live positions.
 *
 * One shared query for every screen (key 'positions-manager'): the pins come from the store,
 * `nextId` from telemetry. It waits for telemetry (`nextId`) and is disabled while the network
 * has no contracts. No polling: it refetches after `refreshAll()` or a successful transaction.
 * While only `nextId` changed, the previous list stays on screen (`isPlaceholderData`).
 */
export function usePositions() {
  const { publicClient, manifest, isReady } = useNetwork();
  const { address } = useWallet();
  const telemetry = useTelemetry();
  const pinnedIds = usePinnedIds(pinScopeOf(manifest));
  const nextId = telemetry.data ? telemetry.data.nextId : null;
  const queryKey = queryKeys.positions(manifest, address, pinnedIds, nextId);

  const query = useQuery<PositionsData>({
    queryKey,
    enabled: isReady && nextId !== null,
    staleTime: 6_000,
    retry: 2,
    retryDelay: 500,
    placeholderData: (previousData, previousQuery) =>
      onlyNextIdChanged(previousQuery?.queryKey, queryKey) ? previousData : undefined,
    queryFn: () =>
      fetchPositions(publicClient, { leashHook: manifest.leashHook, address, pinnedIds, nextId }),
  });

  return {
    ...query,
    /** `nextId` from telemetry, or null while it loads. Ids run from 1 to `nextId - 1`. */
    nextId,
    /** The pinned ids the list was asked with, most recently pinned first. */
    pinnedIds,
    /** True until the first list is on screen (telemetry or the scan still loading). */
    isLoadingFirst: isReady && !query.data && (nextId === null || query.isLoading),
  };
}
