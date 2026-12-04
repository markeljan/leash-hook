import type { PrivyClientConfig } from '@privy-io/react-auth';
import { anvilChain, unichainMainnetChain, unichainSepoliaChain } from '../../lib/chains';
import { WALLETCONNECT_PROJECT_ID } from '../env';

/** Shown under the title of Privy's wallet picker (the design's own sentence). */
export const CONNECT_DESCRIPTION = 'You only need a wallet to deposit or change a position.';

/** The Leash mark from the brand sheet. Privy accepts an element as the picker's logo. */
const leashMark = (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 34 34"
    width="48"
    height="48"
    role="img"
    aria-label="Leash"
  >
    <rect width="34" height="34" rx="10" fill="#10131A" />
    <circle cx="11" cy="11" r="4.2" fill="none" stroke="#C8F03C" strokeWidth="2.6" />
    <path
      d="M14 14.2c5.5 1.2 1.2 9.3 7.6 9.6"
      fill="none"
      stroke="#C8F03C"
      strokeWidth="2.6"
      strokeLinecap="round"
    />
    <circle cx="24.4" cy="23.6" r="3.2" fill="#C8F03C" />
  </svg>
);

/**
 * External wallets only. The app never calls `login()`, so there is no Privy user, no
 * signature and no session token; these settings also keep the dashboard from adding anything:
 * the only login method is 'wallet' and embedded wallets are off for both chain families.
 */
export const privyConfig: PrivyClientConfig = {
  loginMethods: ['wallet'],
  embeddedWallets: {
    ethereum: { createOnLogin: 'off' },
    solana: { createOnLogin: 'off' },
    showWalletUIs: false,
  },
  // The app's own chain objects, so a wallet that lacks one is offered the same RPC and explorer.
  supportedChains: [unichainSepoliaChain, unichainMainnetChain, anvilChain],
  defaultChain: unichainSepoliaChain,
  walletConnectCloudProjectId: WALLETCONNECT_PROJECT_ID,
  appearance: {
    theme: 'light',
    accentColor: '#2B3FE8',
    logo: leashMark,
    landingHeader: 'Connect a wallet',
    showWalletLoginFirst: true,
    walletChainType: 'ethereum-only',
    // Detected wallets first: Rabby and every other EIP-6963 extension show up there.
    walletList: ['detected_ethereum_wallets', 'metamask', 'coinbase_wallet', 'wallet_connect_qr'],
  },
};
