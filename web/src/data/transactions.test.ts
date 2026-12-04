import {
  ChainMismatchError,
  maxUint256,
  type PublicClient,
  type TransactionReceipt,
  UserRejectedRequestError,
} from 'viem';
import { afterEach, beforeEach, describe, expect, type MockInstance, test, vi } from 'vitest';
import { demoErc20Abi, leashHookAbi } from '../generated/abis';
import { DEPLOYMENTS } from '../generated/deployments';
import { unichainSepoliaChain } from '../lib/chains';

// The wallet layer and the toasts are replaced; everything else is the real runner.
const wallet = vi.hoisted(() => ({
  state: {
    isConnected: true,
    address: '0x00000000000000000000000000000000000000A1' as `0x${string}` | undefined,
    chainId: 1301 as number | undefined,
  },
  switchChain: vi.fn<(chainId: number) => Promise<boolean>>(),
  writeContract: vi.fn<(parameters: Record<string, unknown>) => Promise<`0x${string}`>>(),
}));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock('../wallet', () => ({
  getWalletState: () => wallet.state,
  switchChain: wallet.switchChain,
  writeContract: wallet.writeContract,
}));
vi.mock('../ui/toast', () => ({ toast: toasts }));

import { queryClient } from './queryClient';
import {
  type ContractCall,
  contractCall,
  DEFAULT_SUCCESS_MESSAGE,
  forgetTransactionOutside,
  getTransactionState,
  IDLE_TX,
  isAnyTransactionRunning,
  REFRESH_WAIT_MS,
  resetAllTransactions,
  resetTransaction,
  runTransaction,
  type TxNetwork,
  type TxState,
  transactionStatusText,
  txScopeOf,
  txStore,
  watchTransactionChannel,
} from './transactions';

const ACCOUNT = '0x00000000000000000000000000000000000000A1';
const HASH_1 = `0x${'11'.repeat(32)}` as const;
const HASH_2 = `0x${'22'.repeat(32)}` as const;
const manifest = DEPLOYMENTS[1301];

const waitForTransactionReceipt =
  vi.fn<(args: { hash: `0x${string}` }) => Promise<Partial<TransactionReceipt>>>();
const publicClient = { waitForTransactionReceipt } as unknown as PublicClient;

const network: TxNetwork = {
  chainId: 1301,
  chainName: 'Unichain Sepolia',
  manifest,
  publicClient,
  isReady: true,
};

const approve = (token: `0x${string}`): ContractCall =>
  contractCall({
    address: token,
    abi: demoErc20Abi,
    functionName: 'approve',
    args: [manifest.leashHook, maxUint256],
  });
const poke = (id: bigint): ContractCall =>
  contractCall({
    address: manifest.leashHook,
    abi: leashHookAbi,
    functionName: 'poke',
    args: [id],
  });

const twoSteps = () => [
  { label: 'Approve LETH', doneLabel: 'LETH approved', call: approve(manifest.demoPool.currency1) },
  { label: 'Rebalance now', doneLabel: 'Rebalanced', call: poke(3n) },
];

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Every state the channel went through, so a progress view can be checked against it. */
function record(channel: string): TxState[] {
  const seen: TxState[] = [];
  txStore.subscribe((state) => {
    const next = state.channels[channel];
    if (next && seen[seen.length - 1] !== next) seen.push(next);
  });
  return seen;
}

const rejection = () =>
  new UserRejectedRequestError(new Error('User rejected the request.') as never);

let invalidate: MockInstance<typeof queryClient.invalidateQueries>;

beforeEach(() => {
  resetAllTransactions();
  wallet.state = { isConnected: true, address: ACCOUNT, chainId: 1301 };
  wallet.switchChain.mockReset().mockResolvedValue(true);
  wallet.writeContract.mockReset().mockResolvedValueOnce(HASH_1).mockResolvedValueOnce(HASH_2);
  waitForTransactionReceipt
    .mockReset()
    .mockImplementation(async ({ hash }) => ({ status: 'success', transactionHash: hash }));
  toasts.success.mockReset();
  toasts.error.mockReset();
  invalidate = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined);
});

afterEach(() => {
  invalidate.mockRestore();
  vi.useRealTimers();
});

describe('a successful run of two steps', () => {
  test('sends each step through the wallet on the app chain and waits on the app client', async () => {
    const result = await runTransaction('positions', network, { steps: twoSteps() });

    expect(wallet.writeContract).toHaveBeenCalledTimes(2);
    expect(wallet.writeContract.mock.calls[0]?.[0]).toMatchObject({
      chainId: 1301,
      address: manifest.demoPool.currency1,
      functionName: 'approve',
      args: [manifest.leashHook, maxUint256],
    });
    expect(wallet.writeContract.mock.calls[1]?.[0]).toMatchObject({
      chainId: 1301,
      address: manifest.leashHook,
      functionName: 'poke',
      args: [3n],
    });
    expect(waitForTransactionReceipt.mock.calls).toEqual([[{ hash: HASH_1 }], [{ hash: HASH_2 }]]);
    expect(wallet.switchChain).not.toHaveBeenCalled();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.hashes).toEqual([HASH_1, HASH_2]);
    expect(result.receipts.map((receipt) => receipt.transactionHash)).toEqual([HASH_1, HASH_2]);
    await expect(result.refreshed).resolves.toBeUndefined();
  });

  test('the second step is not sent before the first is confirmed', async () => {
    const firstReceipt = deferred<Partial<TransactionReceipt>>();
    waitForTransactionReceipt.mockReset().mockReturnValueOnce(firstReceipt.promise);
    waitForTransactionReceipt.mockResolvedValue({ status: 'success' });

    const run = runTransaction('positions', network, { steps: twoSteps() });
    await vi.waitFor(() => expect(waitForTransactionReceipt).toHaveBeenCalledTimes(1));
    expect(wallet.writeContract).toHaveBeenCalledTimes(1);
    firstReceipt.resolve({ status: 'success' });
    await run;
    expect(wallet.writeContract).toHaveBeenCalledTimes(2);
  });

  test('leaves a state a progress view can render at every moment', async () => {
    const seen = record('positions');
    await runTransaction('positions', network, {
      steps: twoSteps(),
      key: 'poke-3',
      successMessage: 'Position #3 rebalanced.',
    });

    const trail = seen.map(
      (state) =>
        `${state.phase}/${state.stage}/${state.activeIndex}/${state.steps.map((step) => step.status).join(',')}`,
    );
    expect(trail).toEqual([
      'running/checking/-1/pending,pending',
      'running/checking/0/pending,pending',
      'running/wallet/0/wallet,pending',
      'running/confirming/0/confirming,pending',
      'running/confirming/0/done,pending',
      'running/checking/1/done,pending',
      'running/wallet/1/done,wallet',
      'running/confirming/1/done,confirming',
      'running/confirming/1/done,done',
      'running/refreshing/-1/done,done',
      'success/null/-1/done,done',
    ]);

    const final = getTransactionState('positions');
    expect(final).toMatchObject({
      phase: 'success',
      key: 'poke-3',
      scope: txScopeOf(manifest),
      error: null,
      hash: HASH_2,
      hashes: [HASH_1, HASH_2],
      successMessage: 'Position #3 rebalanced.',
    });
    expect(final.steps).toEqual([
      { id: '0', label: 'Approve LETH', doneLabel: 'LETH approved', status: 'done', hash: HASH_1 },
      { id: '1', label: 'Rebalance now', doneLabel: 'Rebalanced', status: 'done', hash: HASH_2 },
    ]);
  });

  test('value and gas reach the wallet unchanged', async () => {
    await runTransaction('swap', network, {
      steps: [
        {
          label: 'Deposit',
          call: contractCall({
            address: manifest.leashHook,
            abi: leashHookAbi,
            functionName: 'poke',
            args: [1n],
            gas: 1_400_000n,
          }),
        },
      ],
    });
    expect(wallet.writeContract.mock.calls[0]?.[0]).toMatchObject({
      gas: 1_400_000n,
      chainId: 1301,
    });
    expect(poke(1n)).toMatchObject({ gas: undefined, value: undefined, functionName: 'poke' });
  });

  test('a step can be skipped, and can build its call from fresh chain state', async () => {
    const when = vi.fn(async () => false);
    const build = vi.fn(() => poke(5n));
    const result = await runTransaction('deposit', network, {
      steps: [
        { id: 'approve0', label: 'Approve LUSD', call: approve(manifest.demoPool.currency0), when },
        { id: 'poke', label: 'Rebalance now', call: build },
      ],
    });

    const context = { account: ACCOUNT, chainId: 1301, manifest, publicClient };
    expect(when).toHaveBeenCalledWith(context);
    expect(build).toHaveBeenCalledWith(context);
    expect(wallet.writeContract).toHaveBeenCalledTimes(1);
    expect(result.ok && result.hashes).toEqual([HASH_1]);
    expect(getTransactionState('deposit').steps.map((step) => [step.id, step.status])).toEqual([
      ['approve0', 'skipped'],
      ['poke', 'done'],
    ]);
  });
});

describe('failures', () => {
  test('the user says no at step 1: nothing else is sent', async () => {
    wallet.writeContract.mockReset().mockRejectedValueOnce(rejection());
    const result = await runTransaction('positions', network, { steps: twoSteps() });

    expect(result).toEqual({
      ok: false,
      error: {
        kind: 'rejected',
        title: 'You cancelled in your wallet.',
        detail: 'Nothing was sent.',
        code: null,
        raw: 'Transaction cancelled in wallet.',
      },
    });
    expect(wallet.writeContract).toHaveBeenCalledTimes(1);
    expect(waitForTransactionReceipt).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
    const state = getTransactionState('positions');
    expect(state).toMatchObject({ phase: 'error', stage: null, activeIndex: -1, hashes: [] });
    expect(state.error?.kind).toBe('rejected');
    expect(state.steps.map((step) => step.status)).toEqual(['failed', 'pending']);
  });

  test('the user says no at step 2: step 1 stays done, is refreshed, and the words say so', async () => {
    wallet.writeContract
      .mockReset()
      .mockResolvedValueOnce(HASH_1)
      .mockRejectedValueOnce(rejection());
    const result = await runTransaction('positions', network, { steps: twoSteps() });

    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatchObject({
      kind: 'rejected',
      title: 'You cancelled in your wallet.',
      // Step 1 was mined, so "Nothing was sent." would be false for this run.
      detail: 'This step was not sent. The earlier steps went through and stay.',
    });
    expect(waitForTransactionReceipt).toHaveBeenCalledTimes(1);
    // What step 1 changed is real: it is refreshed even though the run stopped.
    expect(invalidate).toHaveBeenCalled();
    const state = getTransactionState('positions');
    expect(state.steps.map((step) => step.status)).toEqual(['done', 'failed']);
    expect(state.hashes).toEqual([HASH_1]);
  });

  test('a wallet that rejects with a plain 4001 error is a cancellation too', async () => {
    wallet.writeContract
      .mockReset()
      .mockRejectedValueOnce(Object.assign(new Error('nope'), { code: 4001 }));
    const result = await runTransaction('positions', network, { steps: twoSteps() });
    expect(!result.ok && result.error.kind).toBe('rejected');
  });

  test('a mined transaction that reverted is a failure', async () => {
    waitForTransactionReceipt.mockReset().mockResolvedValue({ status: 'reverted' });
    const result = await runTransaction('positions', network, { steps: twoSteps() });

    expect(result).toEqual({
      ok: false,
      error: {
        kind: 'reverted',
        title: 'The transaction was reverted on-chain.',
        detail: 'Nothing changed. A rule stopped it or it ran out of gas. You can try again.',
        code: null,
        raw: 'The transaction was mined but reverted.',
      },
    });
    expect(wallet.writeContract).toHaveBeenCalledTimes(1);
    expect(invalidate).not.toHaveBeenCalled();
    const state = getTransactionState('positions');
    expect(state.phase).toBe('error');
    // The hash stays, so the screen can link to the reverted transaction.
    expect(state.steps[0]).toMatchObject({ status: 'failed', hash: HASH_1 });
    expect(state.hash).toBe(HASH_1);
  });

  test('a contract error keeps its name for the mono line', async () => {
    wallet.writeContract
      .mockReset()
      .mockRejectedValueOnce(new Error('execution reverted: RateLimited()'));
    const result = await runTransaction('positions', network, { steps: twoSteps().slice(1) });
    expect(!result.ok && result.error).toMatchObject({
      kind: 'contract',
      code: 'RateLimited',
      title: 'Daily move limit reached.',
    });
  });

  test('a wallet on another chain at send time is refused by the wallet layer', async () => {
    wallet.writeContract
      .mockReset()
      .mockRejectedValueOnce(
        new ChainMismatchError({ chain: unichainSepoliaChain, currentChainId: 1 }),
      );
    const result = await runTransaction('positions', network, { steps: twoSteps() });
    expect(!result.ok && result.error.kind).toBe('wrong-network');
    expect(!result.ok && result.error.raw).toBe(
      'The current chain of the wallet (id: 1) does not match the target chain for the transaction (id: 1301 – Unichain Sepolia).',
    );
  });

  test('a failing `when` or a failing receipt wait is reported, never thrown', async () => {
    const whenFails = await runTransaction('a', network, {
      steps: [
        {
          label: 'Approve',
          call: poke(1n),
          when: () => Promise.reject(new TypeError('Failed to fetch')),
        },
      ],
    });
    expect(!whenFails.ok && whenFails.error.kind).toBe('network');
    expect(wallet.writeContract).not.toHaveBeenCalled();

    waitForTransactionReceipt.mockReset().mockRejectedValue(new Error('Timed out'));
    const waitFails = await runTransaction('b', network, {
      steps: [{ label: 'Poke', call: poke(1n) }],
    });
    expect(!waitFails.ok && waitFails.error).toMatchObject({ kind: 'other', detail: 'Timed out' });
    expect(getTransactionState('b').steps[0]?.status).toBe('failed');
  });
});

describe('pre-checks, in order', () => {
  test('1. no wallet: nothing is asked of the wallet', async () => {
    wallet.state = { isConnected: false, address: undefined, chainId: undefined };
    const result = await runTransaction(
      'positions',
      { ...network, isReady: false },
      {
        steps: twoSteps(),
      },
    );

    expect(result).toEqual({
      ok: false,
      error: {
        kind: 'not-connected',
        title: 'Connect a wallet first.',
        detail: 'You only need a wallet to deposit or change a position.',
        code: null,
        raw: 'Connect your wallet to submit on-chain actions.',
      },
    });
    expect(wallet.switchChain).not.toHaveBeenCalled();
    expect(wallet.writeContract).not.toHaveBeenCalled();
    const state = getTransactionState('positions');
    expect(state.phase).toBe('error');
    expect(state.steps.map((step) => step.status)).toEqual(['pending', 'pending']);
  });

  test('2. a network with no contracts: no switch is attempted, even from another chain', async () => {
    wallet.state = { isConnected: true, address: ACCOUNT, chainId: 1 };
    const result = await runTransaction(
      'positions',
      { ...network, isReady: false },
      {
        steps: twoSteps(),
      },
    );

    expect(!result.ok && result.error).toMatchObject({
      kind: 'not-ready',
      title: 'Unichain Sepolia is not live yet.',
      raw: 'Contracts are not deployed on the selected network.',
    });
    expect(wallet.switchChain).not.toHaveBeenCalled();
    expect(wallet.writeContract).not.toHaveBeenCalled();
  });

  test('3. wrong chain, the wallet switches: the run goes on', async () => {
    wallet.state = { isConnected: true, address: ACCOUNT, chainId: 1 };
    const seen = record('positions');
    const result = await runTransaction('positions', network, { steps: twoSteps() });

    expect(wallet.switchChain.mock.calls).toEqual([[1301]]);
    expect(seen.some((state) => state.stage === 'switching')).toBe(true);
    // The switch was asked for before anything was sent.
    expect(wallet.switchChain.mock.invocationCallOrder[0]).toBeLessThan(
      wallet.writeContract.mock.invocationCallOrder[0] ?? 0,
    );
    expect(result.ok).toBe(true);
    expect(wallet.writeContract).toHaveBeenCalledTimes(2);
  });

  test('3. wrong chain, the switch is refused: one attempt, nothing sent', async () => {
    wallet.state = { isConnected: true, address: ACCOUNT, chainId: 1 };
    wallet.switchChain.mockReset().mockResolvedValue(false);
    const result = await runTransaction('positions', network, { steps: twoSteps() });

    expect(wallet.switchChain).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      ok: false,
      error: {
        kind: 'wrong-network',
        title: 'Your wallet is on chain 1.',
        detail: 'This pool lives on Unichain Sepolia, so nothing can be sent until you switch.',
        code: null,
        raw: 'Switch your wallet to unichain-sepolia (1301) first.',
      },
    });
    expect(wallet.writeContract).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
  });
});

describe('one run per channel', () => {
  test('a second submit while one is running is ignored', async () => {
    const pending = deferred<`0x${string}`>();
    wallet.writeContract.mockReset().mockReturnValueOnce(pending.promise).mockResolvedValue(HASH_2);

    const first = runTransaction('positions', network, { steps: twoSteps(), key: 'poke-3' });
    await vi.waitFor(() => expect(wallet.writeContract).toHaveBeenCalledTimes(1));
    const before = getTransactionState('positions');
    expect(before.phase).toBe('running');
    expect(isAnyTransactionRunning()).toBe(true);

    const second = await runTransaction('positions', network, {
      steps: [{ label: 'Withdraw', call: poke(9n) }],
      key: 'withdraw-9',
    });
    expect(second.ok).toBe(false);
    expect(!second.ok && second.error.kind).toBe('busy');
    // Nothing about the run in progress changed, and nothing new was sent.
    expect(getTransactionState('positions')).toBe(before);
    expect(wallet.writeContract).toHaveBeenCalledTimes(1);
    expect(toasts.error).not.toHaveBeenCalled();

    // Clearing does nothing while it runs.
    resetTransaction('positions');
    expect(getTransactionState('positions')).toBe(before);

    pending.resolve(HASH_1);
    expect((await first).ok).toBe(true);
    expect(isAnyTransactionRunning()).toBe(false);
  });

  test('another channel is free meanwhile', async () => {
    const pending = deferred<`0x${string}`>();
    wallet.writeContract.mockReset().mockReturnValueOnce(pending.promise).mockResolvedValue(HASH_2);
    const first = runTransaction('positions', network, {
      steps: [{ label: 'Poke', call: poke(1n) }],
    });
    await vi.waitFor(() => expect(wallet.writeContract).toHaveBeenCalledTimes(1));

    const other = await runTransaction('faucet', network, {
      steps: [{ label: 'Poke', call: poke(2n) }],
    });
    expect(other.ok).toBe(true);
    pending.resolve(HASH_1);
    await first;
  });

  test('a new run clears the last result; reset clears a finished run', async () => {
    wallet.writeContract.mockReset().mockRejectedValueOnce(rejection()).mockResolvedValue(HASH_1);
    await runTransaction('positions', network, { steps: [{ label: 'Poke', call: poke(1n) }] });
    expect(getTransactionState('positions').phase).toBe('error');

    const seen = record('positions');
    await runTransaction('positions', network, { steps: [{ label: 'Poke', call: poke(1n) }] });
    expect(seen[0]).toMatchObject({ phase: 'running', error: null, hashes: [] });
    expect(getTransactionState('positions').phase).toBe('success');

    resetTransaction('positions');
    expect(getTransactionState('positions')).toBe(IDLE_TX);
  });

  test('a finished run of another network is forgotten, a running one is not', async () => {
    await runTransaction('positions', network, { steps: [{ label: 'Poke', call: poke(1n) }] });
    const elsewhere = txScopeOf(DEPLOYMENTS[31337]);
    forgetTransactionOutside('positions', txScopeOf(manifest));
    expect(getTransactionState('positions').phase).toBe('success');
    forgetTransactionOutside('positions', elsewhere);
    expect(getTransactionState('positions')).toBe(IDLE_TX);

    const pending = deferred<`0x${string}`>();
    wallet.writeContract.mockReset().mockReturnValueOnce(pending.promise);
    const run = runTransaction('positions', network, {
      steps: [{ label: 'Poke', call: poke(1n) }],
    });
    await vi.waitFor(() => expect(wallet.writeContract).toHaveBeenCalledTimes(1));
    forgetTransactionOutside('positions', elsewhere);
    expect(getTransactionState('positions').phase).toBe('running');
    pending.resolve(HASH_1);
    await run;
  });

  test('the scope is the chain, the hook and the swap router', () => {
    expect(txScopeOf(manifest)).toBe(
      `1301:${manifest.leashHook.toLowerCase()}:${manifest.swapRouter.toLowerCase()}`,
    );
    const otherRouter = { ...manifest, swapRouter: manifest.backtester };
    const otherBacktester = { ...manifest, backtester: manifest.swapRouter };
    expect(txScopeOf(otherRouter)).not.toBe(txScopeOf(manifest));
    expect(txScopeOf(otherBacktester)).toBe(txScopeOf(manifest));
  });
});

describe('what a successful run refreshes', () => {
  const one = () => [{ label: 'Poke', call: poke(1n) }];

  test('by default: every query (the old "refresh all")', async () => {
    await runTransaction('positions', network, { steps: one() });
    expect(invalidate.mock.calls).toEqual([[]]);
  });

  test("'balances': the wallet balances and allowances only (the faucet)", async () => {
    await runTransaction('faucet', network, { steps: one(), invalidate: 'balances' });
    expect(invalidate.mock.calls).toEqual([[{ queryKey: ['deposit-balances'] }]]);
  });

  test("'none': nothing", async () => {
    await runTransaction('positions', network, { steps: one(), invalidate: 'none' });
    expect(invalidate).not.toHaveBeenCalled();
  });

  test('a list of key prefixes: each of them', async () => {
    await runTransaction('positions', network, {
      steps: one(),
      invalidate: [['author-fees'], ['deposit-balances']],
    });
    expect(invalidate.mock.calls).toEqual([
      [{ queryKey: ['author-fees'] }],
      [{ queryKey: ['deposit-balances'] }],
    ]);
  });

  test('a function: called once, after the last receipt', async () => {
    const custom = vi.fn(async () => undefined);
    await runTransaction('positions', network, { steps: one(), invalidate: custom });
    expect(custom).toHaveBeenCalledTimes(1);
    expect(invalidate).not.toHaveBeenCalled();
    expect(custom.mock.invocationCallOrder[0]).toBeGreaterThan(
      waitForTransactionReceipt.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY,
    );
  });

  test('the channel stays busy until the queries on screen are back', async () => {
    const refetch = deferred<void>();
    invalidate.mockReset().mockReturnValue(refetch.promise);
    let settled = false;
    const run = runTransaction('positions', network, { steps: one() }).then((result) => {
      settled = true;
      return result;
    });

    await vi.waitFor(() => expect(getTransactionState('positions').stage).toBe('refreshing'));
    expect(getTransactionState('positions').phase).toBe('running');
    expect(getTransactionState('positions').steps[0]?.status).toBe('done');
    expect(settled).toBe(false);

    refetch.resolve();
    expect((await run).ok).toBe(true);
    expect(getTransactionState('positions')).toMatchObject({ phase: 'success', stage: null });
  });

  test('a slow node cannot hold the buttons longer than the cap', async () => {
    vi.useFakeTimers();
    invalidate.mockReset().mockReturnValue(new Promise<void>(() => undefined));
    const run = runTransaction('positions', network, { steps: one() });
    await vi.advanceTimersByTimeAsync(REFRESH_WAIT_MS - 1);
    expect(getTransactionState('positions').phase).toBe('running');
    await vi.advanceTimersByTimeAsync(1);
    expect((await run).ok).toBe(true);
    expect(getTransactionState('positions').phase).toBe('success');
  });

  test('a failing refetch does not turn a confirmed run into a failure', async () => {
    invalidate.mockReset().mockRejectedValue(new Error('node down'));
    const result = await runTransaction('positions', network, { steps: one() });
    expect(result.ok).toBe(true);
  });
});

describe('who hears about the result', () => {
  const one = () => [{ label: 'Poke', call: poke(1n) }];

  test('nobody is showing the channel: a toast', async () => {
    await runTransaction('positions', network, { steps: one(), successMessage: 'Done.' });
    expect(toasts.success.mock.calls).toEqual([['Done.']]);

    await runTransaction('positions', network, { steps: one() });
    expect(toasts.success).toHaveBeenLastCalledWith(DEFAULT_SUCCESS_MESSAGE);

    wallet.writeContract.mockReset().mockRejectedValueOnce(new Error('RateLimited'));
    await runTransaction('positions', network, { steps: one() });
    expect(toasts.error.mock.calls).toEqual([
      [
        'Daily move limit reached.',
        {
          description:
            'The count resets at 00:00 UTC. A position set to 0 moves a day stays paused until that limit is raised.',
          code: 'RateLimited',
        },
      ],
    ]);
  });

  test('a screen is showing the channel on the same network: no toast', async () => {
    const stop = watchTransactionChannel('positions', txScopeOf(manifest));
    await runTransaction('positions', network, { steps: one() });
    wallet.writeContract.mockReset().mockRejectedValueOnce(rejection());
    await runTransaction('positions', network, { steps: one() });
    expect(toasts.success).not.toHaveBeenCalled();
    expect(toasts.error).not.toHaveBeenCalled();

    stop();
    wallet.writeContract.mockReset().mockResolvedValue(HASH_1);
    await runTransaction('positions', network, { steps: one() });
    expect(toasts.success).toHaveBeenCalledTimes(1);
  });

  test('the screen moved to another network meanwhile: a toast', async () => {
    const stop = watchTransactionChannel('positions', txScopeOf(DEPLOYMENTS[31337]));
    await runTransaction('positions', network, { steps: one() });
    expect(toasts.success).toHaveBeenCalledTimes(1);
    stop();
  });

  test('a watcher of another channel does not count', async () => {
    const stop = watchTransactionChannel('deposit');
    await runTransaction('positions', network, { steps: one() });
    expect(toasts.success).toHaveBeenCalledTimes(1);
    stop();
  });
});

describe('transactionStatusText', () => {
  const running = (patch: Partial<TxState>): TxState => ({
    ...IDLE_TX,
    phase: 'running',
    steps: [
      { id: '0', label: 'Approve LETH', doneLabel: 'LETH approved', status: 'pending', hash: null },
    ],
    ...patch,
  });

  test('one sentence per moment', () => {
    expect(transactionStatusText(IDLE_TX)).toBeNull();
    expect(transactionStatusText(running({ stage: 'checking', activeIndex: -1 }))).toBe(
      'Getting ready.',
    );
    expect(transactionStatusText(running({ stage: 'switching' }))).toBe(
      'Waiting for your wallet to switch network.',
    );
    expect(transactionStatusText(running({ stage: 'wallet', activeIndex: 0 }))).toBe(
      'Approve LETH. Waiting for you in your wallet.',
    );
    // Sent is not confirmed: the sentence must not say "approved" yet.
    expect(transactionStatusText(running({ stage: 'confirming', activeIndex: 0 }))).toBe(
      'Approve LETH. Sent, waiting for the network.',
    );
    expect(transactionStatusText(running({ stage: 'refreshing', activeIndex: -1 }))).toBe(
      'Confirmed. Updating the figures.',
    );
    expect(transactionStatusText({ ...IDLE_TX, phase: 'success' })).toBe('Confirmed on-chain.');
    expect(transactionStatusText({ ...IDLE_TX, phase: 'success', successMessage: 'Done.' })).toBe(
      'Done.',
    );
    expect(
      transactionStatusText({
        ...IDLE_TX,
        phase: 'error',
        error: { kind: 'rejected', title: 'A.', detail: 'B.', code: null, raw: '' },
      }),
    ).toBe('A. B.');
  });
});
