import { defineChain } from 'viem';
import { DEPLOYMENTS, type SupportedChainId } from '../generated/deployments';

export const unichainMainnetChain = defineChain({
  id: 130,
  name: 'Unichain',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: {
    default: { http: [DEPLOYMENTS[130].rpcUrl] },
  },
  blockExplorers: {
    default: {
      name: 'Uniscan',
      url: DEPLOYMENTS[130].explorerUrl || 'https://uniscan.xyz',
    },
  },
  testnet: false,
});

export const unichainSepoliaChain = defineChain({
  id: 1301,
  name: 'Unichain Sepolia',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: {
    default: { http: [DEPLOYMENTS[1301].rpcUrl] },
  },
  blockExplorers: {
    default: {
      name: 'Uniscan',
      url: DEPLOYMENTS[1301].explorerUrl || 'https://sepolia.uniscan.xyz',
    },
  },
  testnet: true,
});

export const anvilChain = defineChain({
  id: 31337,
  name: 'Local Anvil',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: {
    default: { http: [DEPLOYMENTS[31337].rpcUrl] },
  },
  testnet: true,
});

export function getChainById(chainId: SupportedChainId) {
  if (chainId === 130) return unichainMainnetChain;
  if (chainId === 1301) return unichainSepoliaChain;
  return anvilChain;
}

/** Full network names, as shown in the header pill, the testnet strip and every message. */
export const CHAIN_FULL_LABELS: Record<SupportedChainId, string> = {
  130: 'Unichain Mainnet',
  1301: 'Unichain Sepolia',
  31337: 'Local Anvil',
};

/** Short network names, for tight places. */
export const CHAIN_SHORT_LABELS: Record<SupportedChainId, string> = {
  130: 'Unichain',
  1301: 'Sepolia',
  31337: 'Anvil',
};

/** True for the networks that only hold demo tokens (Unichain Sepolia, Local Anvil). */
export function isTestnetChain(chainId: SupportedChainId): boolean {
  return getChainById(chainId).testnet === true;
}

/** True on Unichain mainnet and Unichain Sepolia (one-second blocks). */
export function isUnichainChain(chainId: SupportedChainId): boolean {
  return chainId === 130 || chainId === 1301;
}

/** One entry of the quick network switcher. */
export interface QuickSwitchChain {
  id: SupportedChainId;
  /** Has live contracts (from the deployment manifest or a saved override). */
  deployed: boolean;
  selected: boolean;
  /**
   * Mainnet without contracts that is not the current selection: listed, labelled "Pending",
   * and not selectable from the switcher (Network settings can still select it).
   */
  pending: boolean;
}

/**
 * The networks a quick switcher offers, by the old header's rules: Unichain Mainnet and
 * Unichain Sepolia always, Local Anvil only while it has contracts or is the selection; an
 * undeployed mainnet is `pending`. Network settings lists every supported network instead.
 */
export function quickSwitchChains(
  chainId: SupportedChainId,
  isChainDeployed: (id: SupportedChainId) => boolean,
): QuickSwitchChain[] {
  const anvilVisible = isChainDeployed(31337) || chainId === 31337;
  const ids: SupportedChainId[] = anvilVisible ? [130, 1301, 31337] : [130, 1301];
  return ids.map((id) => {
    const deployed = isChainDeployed(id);
    const selected = id === chainId;
    return { id, deployed, selected, pending: id === 130 && !deployed && !selected };
  });
}
