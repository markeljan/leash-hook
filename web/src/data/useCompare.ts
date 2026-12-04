import { useQuery } from '@tanstack/react-query';
import { useDeferredValue } from 'react';
import { useNetwork } from '../hooks/useNetwork';
import { isNonZeroAddress } from '../lib/format';
import { hasValidationErrors, validateGuardrailsAndRange } from '../lib/guardrails';
import { type SandboxState, useSandbox } from '../state';
import {
  type CompareRow,
  candidateAddressesOf,
  effectiveWindowFor,
  fetchCompare,
  MIN_COMPARE_WINDOW,
  maxSafeWindowFor,
  scoreCompareRows,
} from './compare';
import { queryKeys } from './keys';
import { useTelemetry } from './useTelemetry';

/** Index of the last network part of the compare key (chain, node, backtester, pool). */
const COMPARE_SCOPE_LENGTH = 5;

function sameCompareScope(previous: readonly unknown[] | undefined, next: readonly unknown[]) {
  if (!previous) return false;
  for (let i = 0; i < COMPARE_SCOPE_LENGTH; i++) {
    if (previous[i] !== next[i]) return false;
  }
  return true;
}

/**
 * What the results area shows, in the old panel's order of precedence (first match wins):
 * the network has no contracts; the live sandbox is invalid; the replay failed; nothing to
 * show yet; rows; nothing at all (no backtester or no strategy on this network).
 */
export type CompareView = 'not-ready' | 'invalid' | 'error' | 'loading' | 'rows' | 'empty';

/**
 * The strategy comparison for a sandbox (default: the shared one from the store): one
 * `Backtester.compare` read (key 'backtester-compare'), re-run when the sandbox, the network
 * or the pool's observation count changes. Read-only: no wallet needed.
 *
 * The query follows a deferred copy of the sandbox, so dragging a slider stays smooth;
 * `validation` and `isValid` follow the live sandbox. While a new replay loads, the previous
 * rows stay on screen (`isPlaceholderData` is true then), unless the network changed. The old
 * panel dropped to its skeleton on every change; this is a deliberate difference.
 * `rows` is undefined whenever the query cannot run, so stale rows never outlive their network
 * or a sandbox that stopped being valid.
 */
export function useCompare(sandboxOverride?: SandboxState) {
  const { publicClient, manifest, isReady } = useNetwork();
  const storeSandbox = useSandbox();
  const sandbox = sandboxOverride ?? storeSandbox;
  const telemetry = useTelemetry();
  const observationCount = telemetry.data?.observationCount ?? 0;
  const spacing = manifest.demoPool.tickSpacing || 60;

  const validation = validateGuardrailsAndRange(
    sandbox.rails,
    spacing,
    sandbox.tickLower,
    sandbox.tickUpper,
  );
  const isValid = !hasValidationErrors(validation);

  const deferred = useDeferredValue(sandbox);
  const deferredValid = !hasValidationErrors(
    validateGuardrailsAndRange(deferred.rails, spacing, deferred.tickLower, deferred.tickUpper),
  );

  const candidates = candidateAddressesOf(manifest.strategies);
  const maxSafeWindow = maxSafeWindowFor(candidates.length);
  const effectiveWindow = effectiveWindowFor(deferred.window, candidates.length);
  const canQuery =
    isReady && isNonZeroAddress(manifest.backtester) && candidates.length > 0 && deferredValid;
  // The observation count is part of the key. Asking before telemetry has answered would run
  // the replay twice on a cold start (once with 0, once with the real count), as the old panel
  // did; on a rate-limited node the first of the two is wasted, so wait for telemetry to settle.
  const telemetrySettled = telemetry.data !== undefined || telemetry.isError;

  const queryKey = queryKeys.compare(
    manifest,
    candidates,
    deferred.rails,
    deferred.tickLower,
    deferred.tickUpper,
    effectiveWindow,
    observationCount,
  );

  const query = useQuery<CompareRow[]>({
    queryKey,
    enabled: canQuery && telemetrySettled,
    staleTime: 6_000,
    retry: 1,
    retryDelay: 500,
    placeholderData: (previousData, previousQuery) =>
      sameCompareScope(previousQuery?.queryKey, queryKey) ? previousData : undefined,
    queryFn: () =>
      fetchCompare(publicClient, manifest, candidates, {
        rails: deferred.rails,
        tickLower: deferred.tickLower,
        tickUpper: deferred.tickUpper,
        window: effectiveWindow,
      }),
  });

  // Placeholder rows are only worth showing while their replacement can still arrive.
  const rows = canQuery && query.data ? scoreCompareRows(query.data) : undefined;
  let view: CompareView = 'empty';
  if (!isReady) view = 'not-ready';
  else if (!isValid) view = 'invalid';
  else if (query.isError) view = 'error';
  else if (rows && rows.length > 0) view = 'rows';
  // Fetching for the first time, or about to: the deferred sandbox is still catching up.
  else if ((canQuery && query.isPending) || !deferredValid) view = 'loading';

  return {
    ...query,
    /** Which of the six states the results area is in. Render from this. */
    view,
    /** The rows with their derived figures (difference, leader, bar width), in contract order. */
    rows,
    /** Intervals replayed (0 until there is data). */
    steps: query.data?.[0]?.replay.steps ?? 0,
    /** The sandbox the hook reads (live, not deferred). */
    sandbox,
    /** Field errors of the live sandbox (`lib/guardrails` messages), empty when valid. */
    validation,
    /** True when the live sandbox passes validation ("Use these settings" is allowed). */
    isValid,
    /** Strategy addresses compared, in order: hold, trailing, volatility (unset ones left out). */
    candidates,
    /** Bounds of the history window control. */
    minWindow: MIN_COMPARE_WINDOW,
    maxSafeWindow,
    /** The window on screen: the chosen one capped at `maxSafeWindow`. */
    displayWindow: Math.min(sandbox.window, maxSafeWindow),
    /** False when the query cannot run (no contracts, no backtester, invalid sandbox). */
    canQuery,
  };
}
