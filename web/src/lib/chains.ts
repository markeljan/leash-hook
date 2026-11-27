import { defineChain } from 'viem';
import { DEPLOYMENTS, type SupportedChainId } from '../generated/deployments';

export const anvilChain = defineChain({
  id: 31337,
  name: 'Local Anvil',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: {
    default: { http: [DEPLOYMENTS[31337].rpcUrl] },
  },
  testnet: true,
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

export const SUPPORTED_CHAINS = [anvilChain, unichainSepoliaChain] as const;

export function getChainById(chainId: SupportedChainId) {
  return chainId === 1301 ? unichainSepoliaChain : anvilChain;
}
