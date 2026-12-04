// Build-time environment of the web app (Vite exposes only VITE_-prefixed variables).
// See web/.env.example for what each one does.
interface ImportMetaEnv {
  /** Privy app ID (exactly 25 characters). Missing or malformed: plain injected-wallet fallback. */
  readonly VITE_PRIVY_APP_ID?: string;
  /** Optional WalletConnect (Reown) project ID used by Privy's WalletConnect QR option. */
  readonly VITE_WALLETCONNECT_PROJECT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
