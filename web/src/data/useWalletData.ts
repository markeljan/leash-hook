import { useQuery } from '@tanstack/react-query';
import { useNetwork } from '../hooks/useNetwork';
import { isNonZeroAddress } from '../lib/format';
import { useWallet } from '../wallet';
import { queryKeys } from './keys';
import { type AuthorFees, fetchAuthorFees, fetchTokenBalances, type TokenBalances } from './tokens';

/**
 * Balances of both pool tokens and what LeashHook may spend of each, for the connected wallet
 * (key 'deposit-balances'). Disabled, with `data` undefined, while no wallet is connected or
 * the network has no contracts. No polling: call `refetch()` for fresh numbers (the deposit
 * flow does so right before deciding on approvals), or let a transaction invalidate it.
 */
export function useTokenBalances() {
  const { publicClient, manifest, isReady } = useNetwork();
  const { address } = useWallet();
  return useQuery<TokenBalances | null>({
    queryKey: queryKeys.balances(manifest, address),
    enabled: isReady && Boolean(address) && isNonZeroAddress(manifest.demoPool.currency1),
    staleTime: 4_000,
    queryFn: () => (address ? fetchTokenBalances(publicClient, manifest, address) : null),
  });
}

const NO_FEES: AuthorFees = { owed0: BigInt(0), owed1: BigInt(0) };

/**
 * Strategy fees the connected wallet can claim, per pool token (key 'author-fees').
 * Disabled while no wallet is connected or the network has no contracts.
 */
export function useAuthorFees() {
  const { publicClient, manifest, isReady } = useNetwork();
  const { address } = useWallet();
  return useQuery<AuthorFees>({
    queryKey: queryKeys.authorFees(manifest, address),
    enabled: isReady && Boolean(address),
    staleTime: 5_000,
    queryFn: () => (address ? fetchAuthorFees(publicClient, manifest, address) : NO_FEES),
  });
}
