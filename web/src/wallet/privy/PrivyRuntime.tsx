import {
  PrivyProvider,
  useConnectWallet,
  useModalStatus,
  usePrivy,
  useWallets,
} from '@privy-io/react-auth';
// WagmiProvider MUST come from @privy-io/wagmi: it is the piece that turns each wallet Privy
// connects into a wagmi connector on the app's config.
import { WagmiProvider } from '@privy-io/wagmi';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import { wagmiConfig } from '../../lib/wagmi';
import { PRIVY_APP_ID } from '../env';
import {
  completePrivyConnect,
  type PrivyWalletLike,
  restorePrivySession,
  setPrivyHandle,
  walletStore,
} from '../runtime';
import { CONNECT_DESCRIPTION, privyConfig } from './config';

/**
 * The lazily loaded half of the Privy bridge. Everything from Privy stays inside this chunk.
 * Provider order is fixed by Privy: PrivyProvider > QueryClientProvider > WagmiProvider.
 */

// Private to the bridge: @privy-io/wagmi only needs it for its internal reconnect mutation.
// The app's own QueryClient (reads, invalidation) is a different object and stays untouched.
const bridgeQueryClient = new QueryClient();

function handleConnected({ wallet }: { wallet: PrivyWalletLike }) {
  void completePrivyConnect(wallet);
}

/** Reports Privy's state to the wallet store and hands the store what it needs. Renders nothing. */
function PrivySync() {
  const { ready } = usePrivy();
  const { wallets, ready: walletsReady } = useWallets();
  const { isOpen } = useModalStatus();
  // connectWallet(), never login(): connect-only, so no Privy account and no signature request.
  const { connectWallet } = useConnectWallet({ onSuccess: handleConnected });

  useEffect(() => {
    setPrivyHandle({
      openWalletPicker: () => connectWallet({ description: CONNECT_DESCRIPTION }),
      wallets,
    });
    return () => setPrivyHandle(null);
  }, [connectWallet, wallets]);

  useEffect(() => {
    if (ready) walletStore.bridgeReady();
  }, [ready]);

  useEffect(() => {
    walletStore.setModalOpen(isOpen);
  }, [isOpen]);

  useEffect(() => {
    if (ready) void restorePrivySession(wallets, walletsReady);
  }, [ready, wallets, walletsReady]);

  return null;
}

export function PrivyRuntime() {
  return (
    <PrivyProvider appId={PRIVY_APP_ID} config={privyConfig}>
      <QueryClientProvider client={bridgeQueryClient}>
        <WagmiProvider config={wagmiConfig}>
          <PrivySync />
        </WagmiProvider>
      </QueryClientProvider>
    </PrivyProvider>
  );
}
