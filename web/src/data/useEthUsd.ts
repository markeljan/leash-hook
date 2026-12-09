import { useQuery } from '@tanstack/react-query';
import { createPublicClient, http, type PublicClient, parseAbi } from 'viem';
import { unichainMainnetChain } from '../lib/chains';
import { ETH_USD_SOURCE, sqrtPriceX96ToEthUsd } from '../lib/usd';

const STATE_VIEW_ABI = parseAbi([
  'function getSlot0(bytes32 poolId) view returns (uint160 sqrtPriceX96, int24 tick, uint24 protocolFee, uint24 lpFee)',
]);

export const ETH_USD_QUERY_KEY = [
  'eth-usd',
  ETH_USD_SOURCE.chainId,
  ETH_USD_SOURCE.poolId,
] as const;

let mainnetClient: PublicClient | null = null;
function client(): PublicClient {
  mainnetClient ??= createPublicClient({
    chain: unichainMainnetChain,
    transport: http(ETH_USD_SOURCE.rpcUrl),
  }) as PublicClient;
  return mainnetClient;
}

/** One read of ETH/USD from the mainnet ETH/USDC pool. */
export async function fetchEthUsd(reader: PublicClient = client()): Promise<number> {
  const [sqrtPriceX96] = await reader.readContract({
    address: ETH_USD_SOURCE.stateView,
    abi: STATE_VIEW_ABI,
    functionName: 'getSlot0',
    args: [ETH_USD_SOURCE.poolId],
  });
  const price = sqrtPriceX96ToEthUsd(sqrtPriceX96);
  if (!Number.isFinite(price) || price <= 0) throw new Error('No ETH/USD price');
  return price;
}

/**
 * Live ETH/USD (a number, or null while loading or when the read fails; USD then shows as "—").
 * Polled every minute. Tests never reach the network: they seed the price with
 * `queryClient.setQueryData(ETH_USD_QUERY_KEY, 2000)`.
 */
export function useEthUsd(): number | null {
  const { data } = useQuery({
    queryKey: ETH_USD_QUERY_KEY,
    queryFn: () => fetchEthUsd(),
    enabled: import.meta.env.MODE !== 'test',
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
  });
  return data ?? null;
}
