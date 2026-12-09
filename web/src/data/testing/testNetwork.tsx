import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import type { PublicClient } from 'viem';
import {
  DEPLOYMENTS,
  type DeploymentManifest,
  SUPPORTED_CHAIN_IDS,
  type SupportedChainId,
} from '../../generated/deployments';
import { NetworkContext, type NetworkContextValue } from '../../hooks/useNetwork';
import { CHAIN_FULL_LABELS, CHAIN_SHORT_LABELS, isTestnetChain } from '../../lib/chains';
import { isNonZeroAddress, isNonZeroBytes32 } from '../../lib/format';
import { buildStrategyLookup } from '../../lib/strategies';
import { ETH_USD_QUERY_KEY } from '../useEthUsd';

/**
 * A hand-made network and read client for tests. Imported by tests only; it is in no bundle.
 *
 *   const client = fakePublicClient({ nextId: () => 4n, getPosition: ([id]) => ... });
 *   render(<TestProviders network={createTestNetwork({ publicClient: client })}>...</TestProviders>);
 */

/** One answer per contract function name; `args` is what the read was called with. */
export type FakeReads = Record<string, (args: readonly unknown[]) => unknown>;

export interface FakePublicClient {
  publicClient: PublicClient;
  /** Every read so far, as "functionName(arg0,arg1)". */
  calls: string[];
  /** How many reads of that function were made. */
  count: (functionName: string) => number;
}

/**
 * A read client that answers `readContract` from a table (a missing entry rejects) and
 * `getBalance` from `reads.getBalance`. A handler may return a value or a promise, or throw.
 */
export function fakePublicClient(reads: FakeReads): FakePublicClient {
  const calls: string[] = [];
  const answer = async (name: string, args: readonly unknown[]) => {
    calls.push(`${name}(${args.map((arg) => String(arg)).join(',')})`);
    const handler = reads[name];
    if (!handler) throw new Error(`fakePublicClient: no answer for ${name}`);
    return handler(args);
  };
  const publicClient = {
    readContract: (request: { functionName: string; args?: readonly unknown[] }) =>
      answer(request.functionName, request.args ?? []),
    getBalance: (request: { address: string }) => answer('getBalance', [request.address]),
  } as unknown as PublicClient;
  return {
    publicClient,
    calls,
    count: (functionName) => calls.filter((call) => call.startsWith(`${functionName}(`)).length,
  };
}

export interface TestNetworkOptions {
  /** Default 1301 (Unichain Sepolia, the deployed testnet). */
  chainId?: SupportedChainId;
  /** Default: the manifest of `chainId`. */
  manifest?: DeploymentManifest;
  /** Default: a client that rejects every read. */
  publicClient?: PublicClient;
  /** Default: worked out from the manifest, as the app does. */
  isReady?: boolean;
  /** Default: the deployment manifests. */
  isChainDeployed?: (id: SupportedChainId) => boolean;
  setChainId?: NetworkContextValue['setChainId'];
  selectChain?: NetworkContextValue['selectChain'];
  saveOverride?: NetworkContextValue['saveOverride'];
  resetOverride?: NetworkContextValue['resetOverride'];
}

function manifestIsReady(manifest: DeploymentManifest): boolean {
  return (
    manifest.deployed &&
    isNonZeroAddress(manifest.leashHook) &&
    isNonZeroBytes32(manifest.demoPool.poolId)
  );
}

/** Everything `useNetwork()` returns, built by hand. */
export function createTestNetwork(options: TestNetworkOptions = {}): NetworkContextValue {
  const chainId = options.chainId ?? 1301;
  const manifest = options.manifest ?? DEPLOYMENTS[chainId];
  const isChainDeployed =
    options.isChainDeployed ?? ((id: SupportedChainId) => manifestIsReady(DEPLOYMENTS[id]));
  return {
    chainId,
    setChainId: options.setChainId ?? (() => undefined),
    manifest,
    baseManifest: DEPLOYMENTS[chainId],
    activeOverride: undefined,
    hasOverride: false,
    isChainDeployed,
    saveOverride: options.saveOverride ?? (() => undefined),
    resetOverride: options.resetOverride ?? (() => undefined),
    publicClient: options.publicClient ?? fakePublicClient({}).publicClient,
    poolKey: {
      currency0: manifest.demoPool.currency0,
      currency1: manifest.demoPool.currency1,
      fee: manifest.demoPool.fee,
      tickSpacing: manifest.demoPool.tickSpacing,
      hooks: manifest.demoPool.hooks,
    },
    strategyLookup: buildStrategyLookup(manifest.strategies),
    isReady: options.isReady ?? manifestIsReady(manifest),
    chainName: CHAIN_FULL_LABELS[chainId],
    chainShortName: CHAIN_SHORT_LABELS[chainId],
    isTestnet: isTestnetChain(chainId),
    fallbackChainId: SUPPORTED_CHAIN_IDS.find((id) => id !== chainId && isChainDeployed(id)),
    chainNameOf: (id) => CHAIN_FULL_LABELS[id],
    selectChain: options.selectChain ?? (() => undefined),
  };
}

/**
 * A fresh react-query client for one test: same options as the app's. Pass `ethUsd` to seed
 * the live ETH price (the read itself is off in tests). It prices real ETH/WETH only: LETH is
 * priced by the demo pool's tick, so seed telemetry to give LETH a USD figure.
 */
export function createTestQueryClient(options: { ethUsd?: number } = {}): QueryClient {
  const client = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } });
  if (options.ethUsd !== undefined) client.setQueryData(ETH_USD_QUERY_KEY, options.ethUsd);
  return client;
}

export interface TestProvidersProps {
  network: NetworkContextValue;
  /** Default: a new client per mount. Pass one to inspect or share the cache. */
  queryClient?: QueryClient;
  /** Seeds the ETH/USD price of the client this mount makes (ignored with `queryClient`). */
  ethUsd?: number;
  children: ReactNode;
}

/** The two providers every data hook needs: react-query and the network. */
export function TestProviders({ network, queryClient, ethUsd, children }: TestProvidersProps) {
  const [ownClient] = useState(() => createTestQueryClient({ ethUsd }));
  return (
    <QueryClientProvider client={queryClient ?? ownClient}>
      <NetworkContext value={network}>{children}</NetworkContext>
    </QueryClientProvider>
  );
}
