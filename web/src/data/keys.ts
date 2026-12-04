import type { DeploymentManifest } from '../generated/deployments';
import type { GuardrailsConfig } from '../lib/guardrails';

/**
 * Query keys, exactly as the old components built them (minus `refreshNonce`). Every key holds
 * the chain id, the node address and the contract addresses it reads, so changing network or
 * saving an override asks again.
 */
export const queryKeys = {
  telemetry: (manifest: DeploymentManifest) =>
    [
      'pool-telemetry',
      manifest.chainId,
      manifest.rpcUrl,
      manifest.leashHook,
      manifest.demoPool.poolId,
    ] as const,

  balances: (manifest: DeploymentManifest, address: string | undefined) =>
    [
      'deposit-balances',
      manifest.chainId,
      manifest.rpcUrl,
      manifest.leashHook,
      manifest.demoPool.currency0,
      manifest.demoPool.currency1,
      address,
    ] as const,

  compare: (
    manifest: DeploymentManifest,
    candidates: readonly string[],
    rails: GuardrailsConfig,
    tickLower: number,
    tickUpper: number,
    window: number,
    observationCount: number,
  ) =>
    [
      'backtester-compare',
      manifest.chainId,
      manifest.rpcUrl,
      manifest.backtester,
      manifest.demoPool.poolId,
      candidates,
      rails,
      tickLower,
      tickUpper,
      window,
      observationCount,
    ] as const,

  positions: (
    manifest: DeploymentManifest,
    address: string | undefined,
    pinnedIds: readonly bigint[],
    nextId: bigint | null,
  ) =>
    [
      'positions-manager',
      manifest.chainId,
      manifest.rpcUrl,
      manifest.leashHook,
      address ?? 'readonly',
      pinnedIds.map((id) => id.toString()),
      nextId !== null ? nextId.toString() : 'loading',
    ] as const,

  authorFees: (manifest: DeploymentManifest, address: string | undefined) =>
    [
      'author-fees',
      manifest.chainId,
      manifest.rpcUrl,
      manifest.leashHook,
      manifest.demoPool.currency0,
      manifest.demoPool.currency1,
      address,
    ] as const,

  strategyFee: (manifest: DeploymentManifest, strategy: string | undefined) =>
    [
      'strategy-fee',
      manifest.chainId,
      manifest.rpcUrl,
      manifest.leashHook,
      strategy?.toLowerCase(),
    ] as const,
};

/** Key prefixes, for invalidating one family of queries. */
export const queryKeyPrefix = {
  telemetry: ['pool-telemetry'],
  balances: ['deposit-balances'],
  compare: ['backtester-compare'],
  positions: ['positions-manager'],
  authorFees: ['author-fees'],
  strategyFee: ['strategy-fee'],
} as const;
