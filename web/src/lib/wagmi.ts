import { createConfig, http, injected } from 'wagmi';
import { createPublicClient, type PublicClient } from 'viem';
import { DEPLOYMENTS, type SupportedChainId } from '../generated/deployments';
import { anvilChain, getChainById, unichainSepoliaChain } from './chains';

export const wagmiConfig = createConfig({
  chains: [anvilChain, unichainSepoliaChain],
  connectors: [injected()],
  transports: {
    [anvilChain.id]: http(DEPLOYMENTS[31337].rpcUrl),
    [unichainSepoliaChain.id]: http(DEPLOYMENTS[1301].rpcUrl),
  },
});

const clientCache = new Map<string, PublicClient>();

export function getReadPublicClient(
  chainId: SupportedChainId,
  rpcUrl: string,
): PublicClient {
  const key = `${chainId}:${rpcUrl}`;
  const existing = clientCache.get(key);
  if (existing) return existing;

  const client = createPublicClient({
    chain: getChainById(chainId),
    transport: http(rpcUrl, { retryCount: 2, retryDelay: 400, timeout: 15_000 }),
  });
  clientCache.set(key, client);
  return client;
}
