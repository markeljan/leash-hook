import { createContext, type ReactNode, use, useEffect } from 'react';
import { SUPPORTED_CHAIN_IDS, type SupportedChainId } from '../generated/deployments';
import { CHAIN_FULL_LABELS, CHAIN_SHORT_LABELS, isTestnetChain } from '../lib/chains';
import { dropPinsOutside, pinScopeOf } from '../state';
import { clearError, getWalletState, switchChain } from '../wallet';
import { useActiveNetwork } from './useActiveNetwork';

/**
 * The app's network, shared by every screen.
 *
 * `useActiveNetwork()` holds the selection in component state, so it must run exactly once:
 * `<NetworkProvider>` calls it above the router and `useNetwork()` reads the result. Never call
 * `useActiveNetwork()` from a screen (each call would get its own, separate selection).
 *
 * The app's chain and the wallet's chain are separate things. Nothing here follows the wallet;
 * only `selectChain` asks the wallet to follow the app.
 */
export interface NetworkContextValue extends ReturnType<typeof useActiveNetwork> {
  /** Full name of the selected network: "Unichain Sepolia". */
  chainName: string;
  /** Short name: "Sepolia". */
  chainShortName: string;
  /** True on Unichain Sepolia and Local Anvil (demo tokens only). */
  isTestnet: boolean;
  /** The first other network that has live contracts, or undefined. For "Use Unichain Sepolia". */
  fallbackChainId: SupportedChainId | undefined;
  /** Full name of a supported network. */
  chainNameOf: (id: SupportedChainId) => string;
  /**
   * Select the app's network and, when a wallet is connected on another chain and the target
   * has live contracts, ask the wallet to switch too (the old header switcher's behaviour).
   * `setChainId` changes the app's network only.
   */
  selectChain: (id: SupportedChainId) => void;
}

/** Exported so a test can put a hand-made network above a screen. */
export const NetworkContext = createContext<NetworkContextValue | null>(null);

function chainNameOf(id: SupportedChainId): string {
  return CHAIN_FULL_LABELS[id];
}

export function NetworkProvider({ children }: { children: ReactNode }) {
  const network = useActiveNetwork();
  const { chainId, setChainId, isChainDeployed } = network;

  // Pinned positions belong to one network and one hook; the old panel forgot them when
  // either changed.
  const pinScope = pinScopeOf(network.manifest);
  useEffect(() => {
    dropPinsOutside(pinScope);
  }, [pinScope]);

  const fallbackChainId = SUPPORTED_CHAIN_IDS.find((id) => id !== chainId && isChainDeployed(id));

  const selectChain = (id: SupportedChainId) => {
    // The old header cleared the connect and switch errors before changing network.
    clearError();
    setChainId(id);
    const wallet = getWalletState();
    if (wallet.isConnected && wallet.chainId !== id && isChainDeployed(id)) {
      void switchChain(id);
    }
  };

  const value: NetworkContextValue = {
    ...network,
    chainName: CHAIN_FULL_LABELS[chainId],
    chainShortName: CHAIN_SHORT_LABELS[chainId],
    isTestnet: isTestnetChain(chainId),
    fallbackChainId,
    chainNameOf,
    selectChain,
  };

  return <NetworkContext value={value}>{children}</NetworkContext>;
}

/** The app's network: selection, manifest with overrides applied, read client, pool key. */
export function useNetwork(): NetworkContextValue {
  const value = use(NetworkContext);
  if (!value) {
    throw new Error('useNetwork() needs <NetworkProvider> above it (see src/main.tsx).');
  }
  return value;
}
