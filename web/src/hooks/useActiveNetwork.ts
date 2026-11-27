import { useCallback, useMemo, useState } from 'react';
import type { Address } from 'viem';
import {
  DEFAULT_CHAIN_ID,
  DEPLOYMENTS,
  type DeploymentManifest,
  type SupportedChainId,
} from '../generated/deployments';
import {
  applyOverride,
  clearChainOverride,
  loadOverrides,
  saveChainOverride,
  type ChainOverride,
} from '../lib/overrides';
import { getReadPublicClient } from '../lib/wagmi';
import { buildStrategyLookup } from '../lib/strategies';
import { isNonZeroAddress, isNonZeroBytes32 } from '../lib/format';

export interface PoolKeyStruct {
  currency0: Address;
  currency1: Address;
  fee: number;
  tickSpacing: number;
  hooks: Address;
}

export function useActiveNetwork() {
  const [chainId, setChainId] = useState<SupportedChainId>(DEFAULT_CHAIN_ID);
  const [overrides, setOverrides] = useState(() => loadOverrides());

  const baseManifest = DEPLOYMENTS[chainId];
  const activeOverride = overrides[chainId];

  const manifest: DeploymentManifest = useMemo(
    () => applyOverride(baseManifest, activeOverride),
    [baseManifest, activeOverride],
  );

  const publicClient = useMemo(
    () => getReadPublicClient(chainId, manifest.rpcUrl),
    [chainId, manifest.rpcUrl],
  );

  const poolKey: PoolKeyStruct = useMemo(
    () => ({
      currency0: manifest.demoPool.currency0,
      currency1: manifest.demoPool.currency1,
      fee: manifest.demoPool.fee,
      tickSpacing: manifest.demoPool.tickSpacing,
      hooks: manifest.demoPool.hooks,
    }),
    [manifest.demoPool],
  );

  const strategyLookup = useMemo(
    () => buildStrategyLookup(manifest.strategies),
    [manifest.strategies],
  );

  const isReady =
    manifest.deployed &&
    isNonZeroAddress(manifest.leashHook) &&
    isNonZeroBytes32(manifest.demoPool.poolId);

  const hasOverride = Boolean(
    activeOverride && Object.values(activeOverride).some((v) => Boolean(v?.trim())),
  );

  const saveOverride = useCallback(
    (next: ChainOverride) => {
      setOverrides(saveChainOverride(chainId, next));
    },
    [chainId],
  );

  const resetOverride = useCallback(() => {
    setOverrides(clearChainOverride(chainId));
  }, [chainId]);

  return {
    chainId,
    setChainId,
    manifest,
    baseManifest,
    activeOverride,
    hasOverride,
    saveOverride,
    resetOverride,
    publicClient,
    poolKey,
    strategyLookup,
    isReady,
  };
}
