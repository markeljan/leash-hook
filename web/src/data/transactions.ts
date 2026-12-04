import type { QueryKey } from '@tanstack/react-query';
import type {
  Abi,
  Address,
  ContractFunctionArgs,
  ContractFunctionName,
  PublicClient,
  TransactionReceipt,
} from 'viem';
import type { WriteContractParameters } from 'wagmi/actions';
import { createStore } from 'zustand/vanilla';
import type { DeploymentManifest, SupportedChainId } from '../generated/deployments';
import {
  describeError,
  type PlainError,
  plainErrorSentence,
  TransactionRevertedError,
} from '../lib/errors';
import { toast } from '../ui/toast';
import { getWalletState, switchChain, writeContract } from '../wallet';
import { queryKeyPrefix } from './keys';
import { queryClient, refreshAll } from './queryClient';

/**
 * The one transaction runner. Every write in the app goes through `runTransaction` (screens
 * use it through `useTransaction`, see useTransaction.ts).
 *
 * What it does, in order:
 *  1. Pre-checks, as the old panels did: a wallet is connected, the selected network has
 *     contracts, the wallet is on the app's chain (if not, it asks the wallet to switch once).
 *  2. For each step: skip it when `when` says so, send it with the wallet layer's
 *     `writeContract` (always with the app's `chainId`, never simulated first), then wait for
 *     the receipt on the APP's read client.
 *  3. A receipt with status "reverted" is a FAILURE. (The old UI treated any mined receipt as
 *     success; this is the one intentional behaviour fix.)
 *  4. After the last receipt it invalidates queries (default: all of them, the old "refresh
 *     all") and stays busy until the queries on screen have come back, at most
 *     `REFRESH_WAIT_MS`. The old panels did the same: a button was not live again, and a
 *     dialog did not close, before the numbers behind it were fresh.
 *
 * It is a plain module, not a hook: the async flow, its try/catch and the state live outside
 * React, so a run survives navigation and nothing here is skipped by React Compiler.
 */

export type Hash = `0x${string}`;

/** A contract write, typed against its ABI by `contractCall`. */
export interface ContractCall {
  /** Contract address (for tests and logs). */
  readonly address: Address;
  /** Function name (for tests and logs). */
  readonly functionName: string;
  /** Arguments (for tests and logs). */
  readonly args: readonly unknown[];
  readonly value: bigint | undefined;
  readonly gas: bigint | undefined;
  /** Sends the write on `chainId` through the connected wallet. Used by the runner. */
  readonly send: (chainId: number) => Promise<Hash>;
}

/**
 * Describe one contract write. Function name and arguments are checked against the ABI, as
 * with wagmi's `writeContract`. `value` and `gas` pass through to the wallet. Do not pass
 * `chainId`: the runner always sends on the app's chain.
 */
export function contractCall<
  const abi extends Abi | readonly unknown[],
  functionName extends ContractFunctionName<abi, 'nonpayable' | 'payable'>,
  args extends ContractFunctionArgs<abi, 'nonpayable' | 'payable', functionName>,
>(parameters: WriteContractParameters<abi, functionName, args>): ContractCall {
  const loose = parameters as unknown as {
    address: Address;
    functionName: string;
    args?: readonly unknown[];
    value?: bigint;
    gas?: bigint;
  };
  return {
    address: loose.address,
    functionName: loose.functionName,
    args: loose.args ?? [],
    value: loose.value,
    gas: loose.gas,
    send: (chainId) =>
      writeContract({ ...parameters, chainId } as WriteContractParameters<abi, functionName, args>),
  };
}

/** What a step can read when it decides to run or builds its call. */
export interface TxStepContext {
  /** The connected wallet's address. */
  account: Address;
  /** The app's chain. */
  chainId: SupportedChainId;
  manifest: DeploymentManifest;
  /** The app's read client (honours the node override). */
  publicClient: PublicClient;
}

export interface TxStep {
  /** Stable id within the run. Default: the step's index. */
  id?: string;
  /** What the user is asked to do, shown while the step waits or runs: "Approve LUSD". */
  label: string;
  /** Shown once the step is confirmed: "LUSD approved". Default: `label`. */
  doneLabel?: string;
  /**
   * The write, or a function that builds it right before sending (read fresh chain state,
   * estimate gas). Arguments and gas overrides are decided here, by the screen.
   */
  call: ContractCall | ((context: TxStepContext) => ContractCall | Promise<ContractCall>);
  /**
   * Return false to skip the step (the allowance is already there). Evaluated right before the
   * step, after the steps before it were confirmed.
   */
  when?: (context: TxStepContext) => boolean | Promise<boolean>;
}

/** What a successful run refreshes. */
export type TxInvalidation =
  /** Every query: prices, comparison, positions, fees, balances. The old "refresh all". */
  | 'all'
  /** Wallet balances and allowances only (the faucet). */
  | 'balances'
  | 'none'
  /** Specific query key prefixes. */
  | readonly QueryKey[]
  /** Anything else. */
  | (() => Promise<unknown> | unknown);

export interface RunTransactionOptions {
  steps: readonly TxStep[];
  /**
   * Which control started the run ("poke-3", "claim-LETH"), so a page can put the spinner on
   * that one button. Stored as `state.key`.
   */
  key?: string;
  /** Default 'all'. */
  invalidate?: TxInvalidation;
  /**
   * One sentence for the success toast that is shown when the run ends while no screen is
   * showing this channel (the user navigated away). Also stored as `state.successMessage`.
   */
  successMessage?: string;
}

/** The slice of `useNetwork()` the runner needs. */
export interface TxNetwork {
  chainId: SupportedChainId;
  chainName: string;
  manifest: DeploymentManifest;
  publicClient: PublicClient;
  isReady: boolean;
}

export type TxPhase = 'idle' | 'running' | 'success' | 'error';

export type TxStepStatus =
  /** Not reached yet. */
  | 'pending'
  /** Sent to the wallet, waiting for the user to confirm. */
  | 'wallet'
  /** Confirmed in the wallet, waiting for the network. */
  | 'confirming'
  | 'done'
  /** `when` returned false. */
  | 'skipped'
  | 'failed';

export interface TxStepState {
  id: string;
  label: string;
  doneLabel: string;
  status: TxStepStatus;
  hash: Hash | null;
}

/** What the runner is doing right now. */
export type TxStage =
  /** Pre-checks. */
  | 'checking'
  /** Asking the wallet to switch to the app's chain. */
  | 'switching'
  /** A step is waiting for the user in the wallet. */
  | 'wallet'
  /** A step is waiting for its receipt. */
  | 'confirming'
  /** Every step is confirmed; the queries on screen are being refetched. */
  | 'refreshing';

export interface TxState {
  phase: TxPhase;
  /** `options.key` of the current or last run. */
  key: string | null;
  /** The network and contracts the run was started on (see `txScopeOf`). */
  scope: string | null;
  steps: readonly TxStepState[];
  /** Index of the step being worked on, or -1. */
  activeIndex: number;
  stage: TxStage | null;
  /** Why the run failed, in plain words. Null unless `phase` is 'error'. */
  error: PlainError | null;
  /** Hash of the last transaction sent in this run. */
  hash: Hash | null;
  /** Hashes of every transaction sent in this run, in order. */
  hashes: readonly Hash[];
  successMessage: string | null;
}

export type TxResult =
  | {
      ok: true;
      hashes: readonly Hash[];
      receipts: readonly TransactionReceipt[];
      /**
       * Resolves when the queries on screen have been refetched. Already resolved when `run`
       * resolves, unless the refetch took longer than `REFRESH_WAIT_MS`.
       */
      refreshed: Promise<void>;
    }
  | { ok: false; error: PlainError };

export const IDLE_TX: TxState = {
  phase: 'idle',
  key: null,
  scope: null,
  steps: [],
  activeIndex: -1,
  stage: null,
  error: null,
  hash: null,
  hashes: [],
  successMessage: null,
};

interface TxStoreState {
  channels: Record<string, TxState>;
}

/** Run state per channel. Module-level, so it outlives the screen that started the run. */
export const txStore = createStore<TxStoreState>()(() => ({ channels: {} }));

/** The state of a channel outside React. */
export function getTransactionState(channel: string): TxState {
  return txStore.getState().channels[channel] ?? IDLE_TX;
}

function setChannel(channel: string, next: TxState): void {
  txStore.setState((state) => ({ channels: { ...state.channels, [channel]: next } }));
}

/** One write per moment: the channel fields and, with `step`, one step, change together. */
function patchChannel(
  channel: string,
  patch: Partial<TxState>,
  step?: { index: number; patch: Partial<TxStepState> },
): void {
  const current = getTransactionState(channel);
  setChannel(channel, {
    ...current,
    ...patch,
    steps: step
      ? current.steps.map((item, i) => (i === step.index ? { ...item, ...step.patch } : item))
      : current.steps,
  });
}

/** Clear a finished run (dismiss its error or success). A running run is left alone. */
export function resetTransaction(channel: string): void {
  if (getTransactionState(channel).phase === 'running') return;
  setChannel(channel, IDLE_TX);
}

/**
 * Forget a finished run that was started on another network or with other contracts, as the
 * old panels cleared their messages on that change. A running run is left alone.
 * `useTransaction` calls this for you.
 */
export function forgetTransactionOutside(channel: string, scope: string): void {
  const current = getTransactionState(channel);
  if (current.phase === 'running' || current.scope === null || current.scope === scope) return;
  setChannel(channel, IDLE_TX);
}

/** Clear every channel. For tests. */
export function resetAllTransactions(): void {
  txStore.setState({ channels: {} }, true);
}

/** True while any channel is running. */
export function isAnyTransactionRunning(): boolean {
  return Object.values(txStore.getState().channels).some((state) => state.phase === 'running');
}

// ---- who is watching ---------------------------------------------------------------------------

interface Watcher {
  channel: string;
  /** The scope the screen is on, or undefined when it shows runs of any scope. */
  scope: string | undefined;
}

const watchers = new Set<Watcher>();

/**
 * Tell the runner that a screen is showing this channel (it shows progress, errors and success
 * inline). While nobody watches, the result of a run is announced with a toast instead. Pass
 * the screen's `scope` (`txScopeOf(manifest)`) and only runs started on that network and those
 * contracts count as shown. Returns the function that stops watching. `useTransaction` calls
 * this for you.
 */
export function watchTransactionChannel(channel: string, scope?: string): () => void {
  const watcher: Watcher = { channel, scope };
  watchers.add(watcher);
  return () => {
    watchers.delete(watcher);
  };
}

function isWatched(channel: string, runScope: string | null): boolean {
  for (const watcher of watchers) {
    if (watcher.channel !== channel) continue;
    if (watcher.scope === undefined || watcher.scope === runScope) return true;
  }
  return false;
}

// ---- the runner --------------------------------------------------------------------------------

/**
 * The scope a run belongs to: the chain, the hook and the swap router, the three things the
 * old panels reset their messages on. A finished run of another scope is not shown.
 */
export function txScopeOf(
  manifest: Pick<DeploymentManifest, 'chainId' | 'leashHook' | 'swapRouter'>,
): string {
  return [
    manifest.chainId,
    manifest.leashHook.toLowerCase(),
    manifest.swapRouter.toLowerCase(),
  ].join(':');
}

/**
 * How long a finished run stays busy while the queries on screen are refetched. A slow node
 * may not hold the buttons longer than this; the refetch itself carries on.
 */
export const REFRESH_WAIT_MS = 10_000;

/** The sentence used when a run gives no `successMessage`. */
export const DEFAULT_SUCCESS_MESSAGE = 'Confirmed on-chain.';

/** Resolves when `promise` settles or after `ms`, whichever comes first. */
function settledWithin(promise: Promise<void>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    void promise.then(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

const BUSY_ERROR: PlainError = {
  kind: 'busy',
  title: 'Another transaction is still in progress.',
  detail: 'Wait for it to finish, then try again.',
  code: null,
  raw: 'Another transaction is still in progress.',
};

function notConnectedError(): PlainError {
  return {
    kind: 'not-connected',
    title: 'Connect a wallet first.',
    detail: 'You only need a wallet to deposit or change a position.',
    code: null,
    raw: 'Connect your wallet to submit on-chain actions.',
  };
}

function notReadyError(network: TxNetwork): PlainError {
  return {
    kind: 'not-ready',
    title: `${network.chainName} is not live yet.`,
    detail: 'Pick a live network in Network settings.',
    code: null,
    raw: 'Contracts are not deployed on the selected network.',
  };
}

function wrongNetworkError(network: TxNetwork, walletChainId: number | undefined): PlainError {
  return {
    kind: 'wrong-network',
    title:
      walletChainId === undefined
        ? 'Your wallet is on another network.'
        : `Your wallet is on chain ${walletChainId}.`,
    detail: `This pool lives on ${network.chainName}, so nothing can be sent until you switch.`,
    code: null,
    raw: `Switch your wallet to ${network.manifest.network} (${network.manifest.chainId}) first.`,
  };
}

async function invalidateAfter(invalidate: TxInvalidation): Promise<void> {
  if (invalidate === 'none') return;
  if (invalidate === 'all') return refreshAll();
  if (invalidate === 'balances') {
    return queryClient.invalidateQueries({ queryKey: queryKeyPrefix.balances });
  }
  if (typeof invalidate === 'function') {
    await invalidate();
    return;
  }
  await Promise.all(invalidate.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}

/**
 * "Nothing was sent" and "nothing changed" are true for the step that stopped, not for a run
 * whose earlier steps were mined (an approval, a mint). Say so.
 */
function afterEarlierSteps(error: PlainError, confirmed: number): PlainError {
  if (confirmed === 0) return error;
  if (error.kind === 'rejected') {
    return { ...error, detail: 'This step was not sent. The earlier steps went through and stay.' };
  }
  if (error.kind === 'reverted') {
    return {
      ...error,
      detail:
        'This step changed nothing. The earlier steps went through and stay. You can try again.',
    };
  }
  if (error.kind === 'wrong-network') {
    return {
      ...error,
      detail:
        'This step was not sent. The earlier steps went through. Switch your wallet, then try again.',
    };
  }
  return error;
}

function fail(channel: string, error: PlainError, failedIndex: number): TxResult {
  const current = getTransactionState(channel);
  setChannel(channel, {
    ...current,
    phase: 'error',
    stage: null,
    activeIndex: -1,
    error,
    steps: current.steps.map((step, i) =>
      i === failedIndex ? { ...step, status: 'failed' } : step,
    ),
  });
  if (!isWatched(channel, current.scope)) {
    toast.error(error.title, {
      description: error.detail ?? undefined,
      code: error.code ?? undefined,
    });
  }
  return { ok: false, error };
}

/**
 * Run the steps in order on `channel`. Resolves with the outcome and never rejects. One run
 * per channel at a time: a second call while one is running resolves `{ ok: false }` with a
 * 'busy' error and changes nothing.
 */
export async function runTransaction(
  channel: string,
  network: TxNetwork,
  options: RunTransactionOptions,
): Promise<TxResult> {
  if (getTransactionState(channel).phase === 'running') {
    return { ok: false, error: BUSY_ERROR };
  }

  setChannel(channel, {
    ...IDLE_TX,
    phase: 'running',
    key: options.key ?? null,
    scope: txScopeOf(network.manifest),
    stage: 'checking',
    steps: options.steps.map((step, index) => ({
      id: step.id ?? String(index),
      label: step.label,
      doneLabel: step.doneLabel ?? step.label,
      status: 'pending',
      hash: null,
    })),
    successMessage: options.successMessage ?? null,
  });

  // 1. Pre-checks.
  const wallet = getWalletState();
  if (!wallet.isConnected || !wallet.address) return fail(channel, notConnectedError(), -1);
  if (!network.isReady) return fail(channel, notReadyError(network), -1);
  if (wallet.chainId !== network.chainId) {
    patchChannel(channel, { stage: 'switching' });
    const switched = await switchChain(network.chainId);
    if (!switched) return fail(channel, wrongNetworkError(network, wallet.chainId), -1);
  }

  const context: TxStepContext = {
    account: wallet.address,
    chainId: network.chainId,
    manifest: network.manifest,
    publicClient: network.publicClient,
  };

  // 2. The steps.
  const hashes: Hash[] = [];
  const receipts: TransactionReceipt[] = [];
  for (const [index, step] of options.steps.entries()) {
    try {
      patchChannel(channel, { activeIndex: index, stage: 'checking' });
      if (step.when && !(await step.when(context))) {
        patchChannel(channel, {}, { index, patch: { status: 'skipped' } });
        continue;
      }
      const call = typeof step.call === 'function' ? await step.call(context) : step.call;

      patchChannel(channel, { stage: 'wallet' }, { index, patch: { status: 'wallet' } });
      const hash = await call.send(network.chainId);
      hashes.push(hash);

      patchChannel(
        channel,
        { stage: 'confirming', hash, hashes: [...hashes] },
        { index, patch: { status: 'confirming', hash } },
      );
      const receipt = await network.publicClient.waitForTransactionReceipt({ hash });
      // 3. Mined is not the same as done.
      if (receipt.status === 'reverted') throw new TransactionRevertedError(hash);
      receipts.push(receipt);
      patchChannel(channel, {}, { index, patch: { status: 'done' } });
    } catch (err) {
      // Earlier steps of this run were mined: what they changed is real, so refresh it.
      if (receipts.length > 0) {
        void invalidateAfter(options.invalidate ?? 'all').catch(() => undefined);
      }
      return fail(channel, afterEarlierSteps(describeError(err), receipts.length), index);
    }
  }

  // 4. Refresh what the write changed, then report success.
  patchChannel(channel, { stage: 'refreshing', activeIndex: -1 });
  const refreshed = invalidateAfter(options.invalidate ?? 'all').catch(() => undefined);
  await settledWithin(refreshed, REFRESH_WAIT_MS);
  patchChannel(channel, { phase: 'success', stage: null });
  if (!isWatched(channel, getTransactionState(channel).scope)) {
    toast.success(options.successMessage ?? DEFAULT_SUCCESS_MESSAGE);
  }
  return { ok: true, hashes, receipts, refreshed };
}

/** One sentence that says where a run is, for a polite live region. Null when idle. */
export function transactionStatusText(state: TxState): string | null {
  if (state.phase === 'idle') return null;
  if (state.phase === 'error') return state.error ? plainErrorSentence(state.error) : null;
  if (state.phase === 'success') return state.successMessage ?? DEFAULT_SUCCESS_MESSAGE;
  if (state.stage === 'switching') return 'Waiting for your wallet to switch network.';
  if (state.stage === 'refreshing') return 'Confirmed. Updating the figures.';
  const step = state.steps[state.activeIndex];
  if (!step || state.stage === 'checking') return 'Getting ready.';
  if (state.stage === 'wallet') return `${step.label}. Waiting for you in your wallet.`;
  // Not `doneLabel`: the step is sent, not confirmed.
  return `${step.label}. Sent, waiting for the network.`;
}
