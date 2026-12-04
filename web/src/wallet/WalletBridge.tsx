import { Component, type ComponentType, type ReactNode, useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { hasPrivy } from './env';
import { privyCanRunHere, startInjectedBridge, startPrivyBridge, walletStore } from './runtime';

/**
 * Connects the wallet store to the outside world. Mount it ONCE, as a sibling of the app:
 *
 *   <StrictMode>
 *     <WalletBridge />
 *     <App />
 *   </StrictMode>
 *
 * It renders nothing of its own (Privy draws its picker in a portal), never wraps the app and
 * never delays it: with no bridge, a slow bridge or a broken bridge the app stays usable
 * read-only and `useWallet().status` says why connecting is not possible.
 */
export function WalletBridge() {
  return hasPrivy ? <PrivyBridge /> : <InjectedBridge />;
}

/** Fallback mode: wagmi's injected connector, no Privy code at all. */
function InjectedBridge() {
  useEffect(() => startInjectedBridge(), []);
  return null;
}

let runtimeImport: Promise<ComponentType> | null = null;

/** Privy, its wagmi bindings, WalletConnect and the Coinbase SDK live behind this import. */
function importPrivyRuntime(): Promise<ComponentType> {
  runtimeImport ??= import('./privy/PrivyRuntime').then((module) => module.PrivyRuntime);
  return runtimeImport;
}

/** `_attempt` only makes retry() run the import again after a failed download. */
function loadPrivyRuntime(_attempt: number, onLoaded: (runtime: ComponentType) => void) {
  let cancelled = false;
  importPrivyRuntime().then(
    (runtime) => {
      if (!cancelled) onLoaded(runtime);
    },
    () => {
      runtimeImport = null;
      if (!cancelled) walletStore.bridgeFailed();
    },
  );
  return () => {
    cancelled = true;
  };
}

const selectAttempt = (state: { attempt: number }) => state.attempt;

/** Privy mode: starts the store at once, then loads the Privy subtree in its own chunk. */
function PrivyBridge() {
  const attempt = useStore(walletStore.api, selectAttempt);
  // Decided once: on an origin Privy refuses, its code is never downloaded.
  const [canRun] = useState(privyCanRunHere);
  const [Runtime, setRuntime] = useState<ComponentType | null>(null);

  useEffect(() => startPrivyBridge(), []);

  useEffect(() => {
    if (!canRun) return;
    return loadPrivyRuntime(attempt, (runtime) => setRuntime(() => runtime));
  }, [attempt, canRun]);

  if (!Runtime) return null;
  // A new key on retry() unmounts Privy and starts it again from scratch.
  return (
    <BridgeBoundary key={attempt}>
      <Runtime />
    </BridgeBoundary>
  );
}

/**
 * The bridge shares a React root with the app, so a crash inside Privy must stop here. The
 * wallet then reports 'unavailable' (with retry) and the rest of the page is untouched.
 */
class BridgeBoundary extends Component<{ children: ReactNode }, { crashed: boolean }> {
  override state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  override componentDidCatch() {
    walletStore.bridgeFailed();
  }

  override render() {
    return this.state.crashed ? null : this.props.children;
  }
}
