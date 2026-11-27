import { isAddress, isHex, zeroAddress, type Address, type Hex } from 'viem';
import type { DeploymentManifest, SupportedChainId } from '../generated/deployments';

const STORAGE_KEY = 'leash.overrides.v1';
const ZERO_BYTES32: Hex =
  '0x0000000000000000000000000000000000000000000000000000000000000000';

export interface ChainOverride {
  rpcUrl?: string;
  leashHook?: string;
  backtester?: string;
  swapRouter?: string;
  poolId?: string;
  currency0?: string;
  currency1?: string;
  hold?: string;
  trailing?: string;
  volatility?: string;
}

type StoredOverrides = Partial<Record<SupportedChainId, ChainOverride>>;

export function loadOverrides(): StoredOverrides {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as StoredOverrides) : {};
  } catch {
    return {};
  }
}

const ADDRESS_KEYS = [
  'leashHook',
  'backtester',
  'swapRouter',
  'currency0',
  'currency1',
  'hold',
  'trailing',
  'volatility',
] as const satisfies ReadonlyArray<keyof ChainOverride>;

export type ChainOverrideErrors = Partial<Record<keyof ChainOverride, string>>;

export function validateChainOverride(override: ChainOverride): ChainOverrideErrors {
  const errors: ChainOverrideErrors = {};

  const rpc = override.rpcUrl?.trim();
  if (rpc) {
    try {
      const parsed = new URL(rpc);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        errors.rpcUrl = 'RPC URL must start with http:// or https://.';
      }
    } catch {
      errors.rpcUrl = 'Enter a valid http(s) RPC endpoint URL.';
    }
  }

  const poolId = override.poolId?.trim();
  if (poolId && (!isHex(poolId) || poolId.length !== 66)) {
    errors.poolId = 'PoolId must be a 32-byte hex string (0x + 64 hex chars).';
  }

  for (const key of ADDRESS_KEYS) {
    const val = override[key]?.trim();
    if (val && !isAddress(val)) {
      errors[key] = 'Must be a valid 20-byte EVM address (0x…).';
    }
  }

  return errors;
}

export function sanitizeChainOverride(override: ChainOverride): ChainOverride {
  const cleaned: ChainOverride = {};
  for (const [k, v] of Object.entries(override) as Array<[keyof ChainOverride, string | undefined]>) {
    const trimmed = v?.trim();
    if (trimmed) cleaned[k] = trimmed;
  }
  return cleaned;
}

export function saveChainOverride(chainId: SupportedChainId, override: ChainOverride): StoredOverrides {
  const cleaned = sanitizeChainOverride(override);
  const next: StoredOverrides = { ...loadOverrides() };
  if (Object.keys(cleaned).length > 0) {
    next[chainId] = cleaned;
  } else {
    delete next[chainId];
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota / private-browsing failures.
    }
  }
  return next;
}

export function clearChainOverride(chainId: SupportedChainId): StoredOverrides {
  const current = loadOverrides();
  delete current[chainId];
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
    } catch {
      // Ignore storage failures.
    }
  }
  return current;
}

function pickAddress(candidate: string | undefined, fallback: Address): Address {
  const trimmed = candidate?.trim();
  if (trimmed && isAddress(trimmed)) return trimmed as Address;
  return fallback;
}

function pickBytes32(candidate: string | undefined, fallback: Hex): Hex {
  const trimmed = candidate?.trim();
  if (trimmed && isHex(trimmed) && trimmed.length === 66) return trimmed as Hex;
  return fallback;
}

export function applyOverride(
  base: DeploymentManifest,
  override?: ChainOverride,
): DeploymentManifest {
  if (!override) return base;
  const leashHook = pickAddress(override.leashHook, base.leashHook);
  const backtester = pickAddress(override.backtester, base.backtester);
  const swapRouter = pickAddress(override.swapRouter, base.swapRouter);
  const poolId = pickBytes32(override.poolId, base.demoPool.poolId);
  const currency0 = pickAddress(override.currency0, base.demoPool.currency0);
  const currency1 = pickAddress(override.currency1, base.demoPool.currency1);
  const hold = pickAddress(override.hold, base.strategies.hold);
  const trailing = pickAddress(override.trailing, base.strategies.trailing);
  const volatility = pickAddress(override.volatility, base.strategies.volatility);
  const rpcUrl = override.rpcUrl?.trim() ? override.rpcUrl.trim() : base.rpcUrl;

  const hasLiveHook = leashHook.toLowerCase() !== zeroAddress;
  const hasLivePool = poolId.toLowerCase() !== ZERO_BYTES32;

  return {
    ...base,
    rpcUrl,
    deployed: base.deployed || (hasLiveHook && hasLivePool),
    leashHook,
    backtester,
    swapRouter,
    strategies: { hold, trailing, volatility },
    demoPool: {
      ...base.demoPool,
      poolId,
      currency0,
      currency1,
      hooks: leashHook,
    },
  };
}
