import type { Abi, ContractFunctionArgs, ContractFunctionName } from 'viem';
import { injected } from 'wagmi';
import {
  type WriteContractParameters,
  type WriteContractReturnType,
  connect as wagmiConnect,
  disconnect as wagmiDisconnect,
  switchChain as wagmiSwitchChain,
  writeContract as wagmiWriteContract,
} from 'wagmi/actions';
import type { SupportedChainId } from '../generated/deployments';
import { wagmiConfig } from '../lib/wagmi';
import { walletMode } from './env';
import { describeWalletError, NOT_CONNECTED_MESSAGE } from './errors';
import { detectBrowserWallet, getPrivyHandle, walletStore } from './runtime';

/**
 * Wallet actions. They are plain functions bound to the one wagmi config, so they work from a
 * component, from the transaction runner, or from a test, with no provider around the caller.
 */

/** Fallback mode: the generic `window.ethereum` connector, as the old UI used; else an EIP-6963 one. */
function pickInjectedConnector() {
  const connectors = wagmiConfig.connectors;
  const generic = connectors.find((connector) => connector.id === 'injected');
  const hasWindowEthereum = Boolean((window as { ethereum?: unknown }).ethereum);
  if (hasWindowEthereum && generic) return generic;
  return connectors.find((connector) => connector.id !== 'injected') ?? generic ?? injected();
}

/**
 * On reload wagmi re-checks the stored session for a moment ('reconnecting'); the connection
 * it shows meanwhile is the persisted one and cannot be acted on yet. Actions wait it out.
 */
async function whenConnectionSettled(timeoutMs = 3_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (wagmiConfig.state.status === 'reconnecting' && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

async function connectInjected(): Promise<void> {
  detectBrowserWallet();
  walletStore.connectStarted();
  try {
    await wagmiConnect(wagmiConfig, { connector: pickInjectedConnector() });
    walletStore.connectSettled();
  } catch (err) {
    walletStore.connectSettled(describeWalletError(err));
  }
}

/**
 * Ask the user to connect a wallet. Returns at once; follow `status` ('connecting', then
 * 'connected' or back to 'disconnected') and `error`.
 *
 * - Privy mode: opens Privy's wallet picker (connect-only: no account, no signature). Only
 *   acts when `status` is 'disconnected': while Privy is loading or unavailable there is no
 *   picker to open (Privy would show an empty overlay), so the UI offers `retry()` instead.
 * - Fallback mode: prompts the browser's injected wallet. With no wallet installed
 *   (`status` 'unavailable') it tries anyway, in case one was injected late, and otherwise
 *   puts the "No browser wallet detected" message in `error`.
 */
export function connect(): void {
  const { status } = walletStore.getView();
  if (walletMode === 'privy') {
    if (status !== 'disconnected') return;
    // A new attempt: the previous attempt's error no longer applies (as in fallback mode).
    walletStore.clearError();
    getPrivyHandle()?.openWalletPicker();
    return;
  }
  if (status === 'disconnected' || status === 'unavailable') void connectInjected();
}

/**
 * End the session. Resolves when the wallet is disconnected and never rejects. The choice
 * survives a reload: wagmi stores a per-connector "disconnected" marker that both wagmi's
 * reconnect and Privy's wallet sync honour, and wallets that support it (MetaMask) also get
 * their site permission revoked.
 */
export async function disconnect(): Promise<void> {
  // Privy keeps its own connections (WalletConnect, Coinbase): end those too. For injected
  // wallets this call is a no-op inside Privy.
  for (const wallet of getPrivyHandle()?.wallets ?? []) {
    try {
      wallet.disconnect();
    } catch {
      // A wallet that cannot disconnect programmatically is still dropped from wagmi below.
    }
  }
  try {
    await whenConnectionSettled();
    await wagmiDisconnect(wagmiConfig);
  } catch (err) {
    walletStore.setError(describeWalletError(err));
  }
}

/**
 * Ask the connected wallet to switch to one of the app's chains: 130, 1301 or 31337 (adds the
 * chain to the wallet when it is unknown). Resolves true on success. On failure, rejection or
 * a chain the app does not configure it resolves false and puts the reason in `error`; it
 * never rejects. `isSwitchingChain` is true while the wallet is asked.
 */
export async function switchChain(chainId: number): Promise<boolean> {
  if (!walletStore.getView().isConnected) {
    walletStore.setError({ code: 'failed', message: NOT_CONNECTED_MESSAGE });
    return false;
  }
  walletStore.switchStarted(chainId);
  try {
    await whenConnectionSettled();
    // wagmi rejects an id outside the config with ChainNotConfiguredError.
    await wagmiSwitchChain(wagmiConfig, { chainId: chainId as SupportedChainId });
    walletStore.switchSettled();
    return true;
  } catch (err) {
    walletStore.switchSettled(describeWalletError(err));
    return false;
  }
}

/**
 * Send a contract write through the connected wallet and resolve with the transaction hash.
 * Same parameters and behaviour as `writeContractAsync` from wagmi's `useWriteContract()`:
 * pass `chainId` and the call rejects with viem's `ChainMismatchError` when the wallet is on
 * another chain (it never switches chain by itself); `value` and `gas` pass through; nothing is
 * simulated first. Rejections are the caller's to show (`decodeContractError`); they do not
 * touch `error`.
 */
export async function writeContract<
  const abi extends Abi | readonly unknown[],
  functionName extends ContractFunctionName<abi, 'nonpayable' | 'payable'>,
  args extends ContractFunctionArgs<abi, 'nonpayable' | 'payable', functionName>,
>(parameters: WriteContractParameters<abi, functionName, args>): Promise<WriteContractReturnType> {
  await whenConnectionSettled();
  // The parameter type is wagmi's own for an unregistered config (so `chainId` is a plain
  // number, as in the old UI's `chainId: manifest.chainId`); the cast narrows it to this config.
  return wagmiWriteContract(wagmiConfig, parameters as never);
}

/**
 * Get out of 'unavailable'. Privy mode: load and start Privy again (8 second budget).
 * Fallback mode: look for a browser wallet again (one may have been installed or unlocked).
 */
export function retry(): void {
  if (walletMode === 'injected') {
    detectBrowserWallet();
    walletStore.clearError();
    return;
  }
  walletStore.retry();
}

/** Dismiss `error`. */
export function clearError(): void {
  walletStore.clearError();
}
