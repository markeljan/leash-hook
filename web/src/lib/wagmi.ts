import { createPublicClient, type PublicClient } from 'viem';
import { createConfig, http, injected } from 'wagmi';
import { DEPLOYMENTS, type SupportedChainId } from '../generated/deployments';
import { hasPrivy } from '../wallet/env';
import { anvilChain, getChainById, unichainMainnetChain, unichainSepoliaChain } from './chains';

/**
 * The ONE wagmi config of the app. The wallet layer (`src/wallet`) drives it in both modes.
 *
 * - No Privy app ID (fallback): a plain `injected()` connector plus EIP-6963 discovery, as before.
 * - Privy app ID set: no connectors of its own, no EIP-6963 discovery and `ssr: true`, because
 *   Privy creates one connector per wallet it connects and hydrates the store itself. These are
 *   the three settings `createConfig` from `@privy-io/wagmi` applies; they are written out here
 *   so that no Privy code is pulled into the first chunk.
 */
export const wagmiConfig = createConfig({
  chains: [unichainMainnetChain, unichainSepoliaChain, anvilChain],
  connectors: hasPrivy ? [] : [injected()],
  multiInjectedProviderDiscovery: !hasPrivy,
  ssr: hasPrivy,
  transports: {
    [unichainMainnetChain.id]: http(DEPLOYMENTS[130].rpcUrl),
    [unichainSepoliaChain.id]: http(DEPLOYMENTS[1301].rpcUrl),
    [anvilChain.id]: http(DEPLOYMENTS[31337].rpcUrl),
  },
});

const clientCache = new Map<string, PublicClient>();

export function getReadPublicClient(chainId: SupportedChainId, rpcUrl: string): PublicClient {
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
