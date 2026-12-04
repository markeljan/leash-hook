/**
 * Wallet mode, chosen ONCE at module load from the build-time environment.
 *
 * A Privy app ID is exactly 25 characters and PrivyProvider throws during render on anything
 * else, so a missing, empty or malformed value selects the plain injected-wallet fallback.
 * This file must stay free of imports: `src/lib/wagmi.ts` reads it to build the one wagmi config.
 */
export type WalletMode = 'privy' | 'injected';

export const PRIVY_APP_ID: string = (import.meta.env.VITE_PRIVY_APP_ID ?? '').trim();

export const hasPrivy: boolean = PRIVY_APP_ID.length === 25;

export const walletMode: WalletMode = hasPrivy ? 'privy' : 'injected';

/** Optional. Without it Privy's WalletConnect option runs on Privy's shared project. */
export const WALLETCONNECT_PROJECT_ID: string | undefined =
  (import.meta.env.VITE_WALLETCONNECT_PROJECT_ID ?? '').trim() || undefined;
