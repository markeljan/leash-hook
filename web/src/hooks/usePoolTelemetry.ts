import { useQuery } from '@tanstack/react-query';
import type { PublicClient } from 'viem';
import { leashHookAbi } from '../generated/abis';
import type { DeploymentManifest } from '../generated/deployments';

export interface TelemetryObservation {
  timestamp: number;
  tick: number;
  feeGrowth0X64: bigint;
  feeGrowth1X64: bigint;
}

export interface PoolTelemetryData {
  observations: TelemetryObservation[];
  latestTick: number | null;
  twapTick: number | null;
  hasTwap: boolean;
  observationCount: number;
  autoQueueLength: number;
  nextId: bigint;
}

export function usePoolTelemetry(
  publicClient: PublicClient,
  manifest: DeploymentManifest,
  isReady: boolean,
) {
  return useQuery<PoolTelemetryData>({
    queryKey: [
      'pool-telemetry',
      manifest.chainId,
      manifest.rpcUrl,
      manifest.leashHook,
      manifest.demoPool.poolId,
    ],
    enabled: isReady,
    staleTime: 6_000,
    refetchInterval: 15_000,
    retry: 2,
    retryDelay: 500,
    queryFn: async () => {
      const address = manifest.leashHook;
      const poolId = manifest.demoPool.poolId;

      const [rawObs, rawTwap, rawCount, rawQueueLen, rawNextId] = await Promise.all([
        publicClient.readContract({
          address,
          abi: leashHookAbi,
          functionName: 'observe',
          args: [poolId, 64],
        }),
        publicClient.readContract({
          address,
          abi: leashHookAbi,
          functionName: 'twapTick',
          args: [poolId],
        }),
        publicClient.readContract({
          address,
          abi: leashHookAbi,
          functionName: 'observationCount',
          args: [poolId],
        }),
        publicClient.readContract({
          address,
          abi: leashHookAbi,
          functionName: 'autoQueueLength',
          args: [poolId],
        }),
        publicClient.readContract({
          address,
          abi: leashHookAbi,
          functionName: 'nextId',
        }),
      ]);

      const observations: TelemetryObservation[] = rawObs.map((o) => ({
        timestamp: Number(o.timestamp),
        tick: Number(o.tick),
        feeGrowth0X64: BigInt(o.feeGrowth0X64),
        feeGrowth1X64: BigInt(o.feeGrowth1X64),
      }));

      const latest = observations.length > 0 ? observations[observations.length - 1] : undefined;
      const [twapVal, hasTwap] = rawTwap;

      return {
        observations,
        latestTick: latest ? latest.tick : null,
        twapTick: hasTwap ? Number(twapVal) : observations.length > 0 ? Number(twapVal) : null,
        hasTwap: Boolean(hasTwap),
        observationCount: Number(rawCount),
        autoQueueLength: Number(rawQueueLen),
        nextId: BigInt(rawNextId),
      };
    },
  });
}
