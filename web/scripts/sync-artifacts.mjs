#!/usr/bin/env node
/**
 * Reads compiled Foundry ABIs from ../out/ and deployment manifests from ../deployments/,
 * and emits strongly typed TypeScript modules into src/generated/abis.ts and
 * src/generated/deployments.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(webDir, '..');
const outDir = path.join(repoRoot, 'out');
const deploymentsDir = path.join(repoRoot, 'deployments');
const generatedDir = path.join(webDir, 'src', 'generated');

fs.mkdirSync(generatedDir, { recursive: true });

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
const ZERO_BYTES32 = '0x0000000000000000000000000000000000000000000000000000000000000000';

/**
 * Minimal standard ERC-20 + DemoToken mint ABI so token reads, approvals,
 * and faucet minting work even if script artifacts are not compiled yet.
 */
const DEMO_ERC20_ABI = [
  {
    type: 'function',
    name: 'name',
    inputs: [],
    outputs: [{ name: '', type: 'string', internalType: 'string' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'symbol',
    inputs: [],
    outputs: [{ name: '', type: 'string', internalType: 'string' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'decimals',
    inputs: [],
    outputs: [{ name: '', type: 'uint8', internalType: 'uint8' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'balanceOf',
    inputs: [{ name: 'account', type: 'address', internalType: 'address' }],
    outputs: [{ name: '', type: 'uint256', internalType: 'uint256' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'allowance',
    inputs: [
      { name: 'owner', type: 'address', internalType: 'address' },
      { name: 'spender', type: 'address', internalType: 'address' },
    ],
    outputs: [{ name: '', type: 'uint256', internalType: 'uint256' }],
    stateMutability: 'view',
  },
  {
    type: 'function',
    name: 'approve',
    inputs: [
      { name: 'spender', type: 'address', internalType: 'address' },
      { name: 'amount', type: 'uint256', internalType: 'uint256' },
    ],
    outputs: [{ name: '', type: 'bool', internalType: 'bool' }],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'mint',
    inputs: [
      { name: 'to', type: 'address', internalType: 'address' },
      { name: 'amount', type: 'uint256', internalType: 'uint256' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
];

/**
 * Minimal DemoPoolRouter ABI matching script/DemoPoolRouter.sol.
 */
const POOL_KEY_COMPONENTS = [
  { name: 'currency0', type: 'address', internalType: 'Currency' },
  { name: 'currency1', type: 'address', internalType: 'Currency' },
  { name: 'fee', type: 'uint24', internalType: 'uint24' },
  { name: 'tickSpacing', type: 'int24', internalType: 'int24' },
  { name: 'hooks', type: 'address', internalType: 'contract IHooks' },
];

const DEMO_POOL_ROUTER_FALLBACK_ABI = [
  {
    type: 'function',
    name: 'swapToTick',
    inputs: [
      {
        name: 'key',
        type: 'tuple',
        internalType: 'struct PoolKey',
        components: POOL_KEY_COMPONENTS,
      },
      { name: 'targetTick', type: 'int24', internalType: 'int24' },
      { name: 'maxAmountIn', type: 'uint256', internalType: 'uint256' },
    ],
    outputs: [
      { name: 'amount0Delta', type: 'int256', internalType: 'int256' },
      { name: 'amount1Delta', type: 'int256', internalType: 'int256' },
    ],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'swapExactIn',
    inputs: [
      {
        name: 'key',
        type: 'tuple',
        internalType: 'struct PoolKey',
        components: POOL_KEY_COMPONENTS,
      },
      { name: 'zeroForOne', type: 'bool', internalType: 'bool' },
      { name: 'amountIn', type: 'uint256', internalType: 'uint256' },
    ],
    outputs: [
      { name: 'amount0Delta', type: 'int256', internalType: 'int256' },
      { name: 'amount1Delta', type: 'int256', internalType: 'int256' },
    ],
    stateMutability: 'nonpayable',
  },
  { type: 'error', name: 'OnlyPoolManager', inputs: [] },
  { type: 'error', name: 'InvalidAmount', inputs: [] },
];

function readAbi(relativePath, fallback = null) {
  const fullPath = path.join(outDir, relativePath);
  if (!fs.existsSync(fullPath)) {
    if (fallback) {
      console.log(`[sync-artifacts] Using fallback ABI for ${relativePath}`);
      return fallback;
    }
    throw new Error(`Missing required Foundry artifact: ${fullPath}`);
  }
  const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  if (!Array.isArray(parsed.abi)) {
    throw new Error(`Artifact has no ABI array: ${fullPath}`);
  }
  return parsed.abi;
}

const abisOutputPath = path.join(generatedDir, 'abis.ts');
const deploymentsOutputPath = path.join(generatedDir, 'deployments.ts');

const hasFoundryOut = fs.existsSync(path.join(outDir, 'LeashHook.sol', 'LeashHook.json'));

if (hasFoundryOut) {
  const leashHookAbi = readAbi('LeashHook.sol/LeashHook.json');
  const backtesterAbi = readAbi('Backtester.sol/Backtester.json');
  const holdStrategyAbi = readAbi('HoldStrategy.sol/HoldStrategy.json');
  const trailingRangeStrategyAbi = readAbi('TrailingRangeStrategy.sol/TrailingRangeStrategy.json');
  const volatilityWidthStrategyAbi = readAbi(
    'VolatilityWidthStrategy.sol/VolatilityWidthStrategy.json',
  );
  const demoPoolRouterAbi = readAbi(
    'DemoPoolRouter.sol/DemoPoolRouter.json',
    DEMO_POOL_ROUTER_FALLBACK_ABI,
  );

  const abisContent = `// AUTO-GENERATED BY scripts/sync-artifacts.mjs — DO NOT EDIT MANUALLY.

export const leashHookAbi = ${JSON.stringify(leashHookAbi, null, 2)} as const;

export const backtesterAbi = ${JSON.stringify(backtesterAbi, null, 2)} as const;

export const holdStrategyAbi = ${JSON.stringify(holdStrategyAbi, null, 2)} as const;

export const trailingRangeStrategyAbi = ${JSON.stringify(trailingRangeStrategyAbi, null, 2)} as const;

export const volatilityWidthStrategyAbi = ${JSON.stringify(volatilityWidthStrategyAbi, null, 2)} as const;

export const demoErc20Abi = ${JSON.stringify(DEMO_ERC20_ABI, null, 2)} as const;

export const demoPoolRouterAbi = ${JSON.stringify(demoPoolRouterAbi, null, 2)} as const;
`;

  fs.writeFileSync(abisOutputPath, abisContent, 'utf8');
} else if (fs.existsSync(abisOutputPath)) {
  console.log(
    '[sync-artifacts] Foundry out/ not present — preserving committed src/generated/abis.ts',
  );
} else {
  throw new Error(
    `Missing Foundry artifacts in ${outDir} and no committed ${abisOutputPath} fallback found.`,
  );
}

/**
 * Default manifest skeletons for Unichain Mainnet (130), Unichain Sepolia (1301),
 * and Local Anvil (31337) so all networks are strongly typed even before a JSON file lands.
 */
const DEFAULT_MANIFESTS = {
  130: {
    chainId: 130,
    network: 'unichain',
    deployed: false,
    rpcUrl: 'https://mainnet.unichain.org',
    explorerUrl: 'https://uniscan.xyz',
    poolManager: '0x1F98400000000000000000000000000000000004',
    swapRouter: ZERO_ADDRESS,
    leashHook: ZERO_ADDRESS,
    backtester: ZERO_ADDRESS,
    strategies: {
      hold: ZERO_ADDRESS,
      trailing: ZERO_ADDRESS,
      volatility: ZERO_ADDRESS,
    },
    demoPool: {
      poolId: ZERO_BYTES32,
      currency0: ZERO_ADDRESS,
      currency1: ZERO_ADDRESS,
      token0Symbol: 'LUSD',
      token1Symbol: 'LETH',
      fee: 3000,
      tickSpacing: 60,
      hooks: ZERO_ADDRESS,
    },
  },
  1301: {
    chainId: 1301,
    network: 'unichain-sepolia',
    deployed: false,
    rpcUrl: 'https://sepolia.unichain.org',
    explorerUrl: 'https://sepolia.uniscan.xyz',
    poolManager: '0x00B036B58a818B1BC34d502D3fE730Db729e62AC',
    swapRouter: ZERO_ADDRESS,
    leashHook: ZERO_ADDRESS,
    backtester: ZERO_ADDRESS,
    strategies: {
      hold: ZERO_ADDRESS,
      trailing: ZERO_ADDRESS,
      volatility: ZERO_ADDRESS,
    },
    demoPool: {
      poolId: ZERO_BYTES32,
      currency0: ZERO_ADDRESS,
      currency1: ZERO_ADDRESS,
      token0Symbol: 'LUSD',
      token1Symbol: 'LETH',
      fee: 3000,
      tickSpacing: 60,
      hooks: ZERO_ADDRESS,
    },
  },
  31337: {
    chainId: 31337,
    network: 'anvil',
    deployed: false,
    rpcUrl: 'http://127.0.0.1:8545',
    explorerUrl: '',
    poolManager: ZERO_ADDRESS,
    swapRouter: ZERO_ADDRESS,
    leashHook: ZERO_ADDRESS,
    backtester: ZERO_ADDRESS,
    strategies: {
      hold: ZERO_ADDRESS,
      trailing: ZERO_ADDRESS,
      volatility: ZERO_ADDRESS,
    },
    demoPool: {
      poolId: ZERO_BYTES32,
      currency0: ZERO_ADDRESS,
      currency1: ZERO_ADDRESS,
      token0Symbol: 'LUSD',
      token1Symbol: 'LETH',
      fee: 3000,
      tickSpacing: 60,
      hooks: ZERO_ADDRESS,
    },
  },
};

function normalizeManifest(raw, fallback) {
  const strategies = {
    hold: raw?.strategies?.hold || fallback.strategies.hold,
    trailing: raw?.strategies?.trailing || fallback.strategies.trailing,
    volatility: raw?.strategies?.volatility || fallback.strategies.volatility,
  };
  const demoPool = {
    poolId: raw?.demoPool?.poolId || fallback.demoPool.poolId,
    currency0: raw?.demoPool?.currency0 || fallback.demoPool.currency0,
    currency1: raw?.demoPool?.currency1 || fallback.demoPool.currency1,
    token0Symbol: raw?.demoPool?.token0Symbol || fallback.demoPool.token0Symbol,
    token1Symbol: raw?.demoPool?.token1Symbol || fallback.demoPool.token1Symbol,
    fee: typeof raw?.demoPool?.fee === 'number' ? raw.demoPool.fee : fallback.demoPool.fee,
    tickSpacing:
      typeof raw?.demoPool?.tickSpacing === 'number'
        ? raw.demoPool.tickSpacing
        : fallback.demoPool.tickSpacing,
    hooks: raw?.demoPool?.hooks || raw?.leashHook || fallback.demoPool.hooks,
  };
  const leashHook = raw?.leashHook || fallback.leashHook;
  const deployed = typeof raw?.deployed === 'boolean' ? raw.deployed : leashHook !== ZERO_ADDRESS;

  return {
    chainId: Number(raw?.chainId ?? fallback.chainId),
    network: String(raw?.network ?? fallback.network),
    deployed,
    rpcUrl: String(raw?.rpcUrl ?? fallback.rpcUrl),
    explorerUrl: String(raw?.explorerUrl ?? fallback.explorerUrl),
    poolManager: raw?.poolManager || fallback.poolManager,
    swapRouter: raw?.swapRouter || fallback.swapRouter,
    leashHook,
    backtester: raw?.backtester || fallback.backtester,
    strategies,
    demoPool,
  };
}

const deployments = {
  130: DEFAULT_MANIFESTS[130],
  1301: DEFAULT_MANIFESTS[1301],
  31337: DEFAULT_MANIFESTS[31337],
};

const hasDeploymentsDir = fs.existsSync(deploymentsDir);
let loadedManifestCount = 0;

if (hasDeploymentsDir) {
  const files = fs
    .readdirSync(deploymentsDir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  for (const file of files) {
    try {
      const fullPath = path.join(deploymentsDir, file);
      const raw = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
      const chainId = Number(raw.chainId ?? path.basename(file, '.json'));
      if (!Number.isFinite(chainId)) continue;
      const fallback = DEFAULT_MANIFESTS[chainId] ?? {
        ...DEFAULT_MANIFESTS[31337],
        chainId,
        network: raw.network ?? `chain-${chainId}`,
      };
      deployments[chainId] = normalizeManifest(raw, fallback);
      loadedManifestCount += 1;
      console.log(
        `[sync-artifacts] Loaded deployments/${file} (chainId=${chainId}, deployed=${deployments[chainId].deployed})`,
      );
    } catch (err) {
      console.warn(`[sync-artifacts] Skipping unreadable manifest ${file}:`, err.message);
    }
  }
}

if (loadedManifestCount > 0 || !fs.existsSync(deploymentsOutputPath)) {
  const deploymentsContent = `// AUTO-GENERATED BY scripts/sync-artifacts.mjs — DO NOT EDIT MANUALLY.
import type { Address, Hex } from 'viem';

export interface StrategyAddresses {
  hold: Address;
  trailing: Address;
  volatility: Address;
}

export interface DemoPoolConfig {
  poolId: Hex;
  currency0: Address;
  currency1: Address;
  token0Symbol: string;
  token1Symbol: string;
  fee: number;
  tickSpacing: number;
  hooks: Address;
}

export interface DeploymentManifest {
  chainId: number;
  network: string;
  deployed: boolean;
  rpcUrl: string;
  explorerUrl: string;
  poolManager: Address;
  swapRouter: Address;
  leashHook: Address;
  backtester: Address;
  strategies: StrategyAddresses;
  demoPool: DemoPoolConfig;
}

export const SUPPORTED_CHAIN_IDS = [130, 1301, 31337] as const;
export type SupportedChainId = (typeof SUPPORTED_CHAIN_IDS)[number];

export const DEPLOYMENTS: Record<SupportedChainId, DeploymentManifest> = ${JSON.stringify(
    {
      130: deployments[130],
      1301: deployments[1301],
      31337: deployments[31337],
    },
    null,
    2,
  )} as const;

export const DEFAULT_CHAIN_ID: SupportedChainId =
  DEPLOYMENTS[130].deployed
    ? 130
    : DEPLOYMENTS[1301].deployed
      ? 1301
      : 31337;
`;

  fs.writeFileSync(deploymentsOutputPath, deploymentsContent, 'utf8');
  console.log('[sync-artifacts] Updated src/generated/deployments.ts');
} else {
  console.log(
    '[sync-artifacts] deployments/ not present — preserving committed src/generated/deployments.ts',
  );
}
