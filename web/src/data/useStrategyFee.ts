import { useQuery } from '@tanstack/react-query';
import type { Address } from 'viem';
import { useNetwork } from '../hooks/useNetwork';
import { isNonZeroAddress } from '../lib/format';
import { queryKeys } from './keys';
import { fetchStrategyFee, type StrategyFee } from './strategyFee';

/**
 * The fee of one strategy, read from the hook's own registry (key 'strategy-fee'). It does not
 * depend on the comparison or on a wallet, so a screen can name the fee while the comparison is
 * empty, loading or invalid.
 *
 * Disabled, with `data` undefined, while the network has no contracts or no strategy address is
 * given. No polling. `perfFeeBps` on the result is the fee to show: undefined until it is known,
 * and for a strategy the hook does not know (its 0 would read as "no fee").
 */
export function useStrategyFee(strategy: Address | undefined) {
  const { publicClient, manifest, isReady } = useNetwork();
  const query = useQuery<StrategyFee>({
    queryKey: queryKeys.strategyFee(manifest, strategy),
    enabled: isReady && isNonZeroAddress(strategy),
    staleTime: 6_000,
    retry: 2,
    retryDelay: 500,
    queryFn: () => {
      if (!isNonZeroAddress(strategy)) throw new Error('No strategy address to read the fee of.');
      return fetchStrategyFee(publicClient, manifest, strategy);
    },
  });

  return {
    ...query,
    /** Basis points of the gain above the benchmark; undefined while unknown or unregistered. */
    perfFeeBps: query.data?.registered ? query.data.perfFeeBps : undefined,
  };
}
