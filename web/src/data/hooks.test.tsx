import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { Address } from 'viem';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { leashHookAbi } from '../generated/abis';
import { DEPLOYMENTS } from '../generated/deployments';
import type { NetworkContextValue } from '../hooks/useNetwork';
import { DEFAULT_GUARDRAILS } from '../lib/guardrails';

const wallet = vi.hoisted(() => ({
  state: {
    isConnected: false,
    address: undefined as `0x${string}` | undefined,
    chainId: undefined as number | undefined,
  },
  switchChain: vi.fn<(chainId: number) => Promise<boolean>>(),
  writeContract: vi.fn<(parameters: Record<string, unknown>) => Promise<`0x${string}`>>(),
  clearError: vi.fn(),
}));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock('../wallet', () => ({
  useWallet: () => wallet.state,
  getWalletState: () => wallet.state,
  switchChain: wallet.switchChain,
  writeContract: wallet.writeContract,
  clearError: wallet.clearError,
}));
vi.mock('../ui/toast', () => ({ toast: toasts }));

import {
  DEFAULT_SANDBOX,
  pinPosition,
  pinScopeOf,
  resetLeashStore,
  type SandboxState,
  updateSandbox,
} from '../state';
import { HISTORY_CAPACITY } from './index';
import { queryClient as appQueryClient } from './queryClient';
import {
  createTestNetwork,
  createTestQueryClient,
  type FakeReads,
  fakePublicClient,
  TestProviders,
} from './testing/testNetwork';
import { contractCall, getTransactionState, resetAllTransactions } from './transactions';
import { useCompare } from './useCompare';
import { useNetworkStatus } from './useNetworkStatus';
import { usePositions } from './usePositions';
import { useStrategyFee } from './useStrategyFee';
import { useTelemetry } from './useTelemetry';
import { useTransaction, useWalletReadiness } from './useTransaction';
import { useAuthorFees, useTokenBalances } from './useWalletData';

const ALICE: Address = '0x00000000000000000000000000000000000000A1';
const BOB: Address = '0x00000000000000000000000000000000000000b2';
const HASH = `0x${'11'.repeat(32)}` as const;
const E18 = 10n ** 18n;
const sepolia = DEPLOYMENTS[1301];

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** A pool with two observations and three live positions owned by Bob. */
function poolReads(over: FakeReads = {}): FakeReads {
  return {
    observe: () => [
      { timestamp: 100, tick: 10, feeGrowth0X64: 1n, feeGrowth1X64: 2n },
      { timestamp: 101, tick: 30, feeGrowth0X64: 3n, feeGrowth1X64: 4n },
    ],
    twapTick: () => [20, true],
    observationCount: () => 2,
    autoQueueLength: () => 1n,
    nextId: () => 4n,
    getPosition: () => ({
      owner: BOB,
      tickLower: -120,
      tickUpper: 120,
      lastMoveDay: 0,
      movesToday: 0,
      strategy: sepolia.strategies.trailing,
      liquidity: 1n,
      benchLiquidity: 1n,
      benchLower: -120,
      benchUpper: 120,
      rails: DEFAULT_GUARDRAILS,
      idle0: 0n,
      idle1: 0n,
    }),
    isAutoRebalance: () => false,
    performance: () => [20n * E18, 20n * E18],
    strategies: () => [ALICE, 1000, 0n, 0n, 0n],
    previewPoke: () => [false, false, 0, 0],
    compare: ([, candidates]) =>
      (candidates as Address[]).map((strategy, index) => ({
        strategy,
        author: ALICE,
        perfFeeBps: 1000,
        liveWins: 0n,
        liveTies: 0n,
        liveLosses: 0n,
        replay: {
          strategyValue: (2000n + BigInt(index) * 10n) * 10n ** 16n,
          benchmarkValue: 20n * E18,
          steps: 63n,
          moves: BigInt(index),
          rejected: 0n,
          finalLower: -120,
          finalUpper: 120,
        },
      })),
    ...over,
  };
}

let network: NetworkContextValue;
let cache = createTestQueryClient();

function wrapper({ children }: { children: ReactNode }) {
  return (
    <TestProviders network={network} queryClient={cache}>
      {children}
    </TestProviders>
  );
}

beforeEach(() => {
  resetLeashStore();
  resetAllTransactions();
  cache = createTestQueryClient();
  wallet.state = { isConnected: false, address: undefined, chainId: undefined };
  wallet.switchChain.mockReset().mockResolvedValue(true);
  wallet.writeContract.mockReset().mockResolvedValue(HASH);
  wallet.clearError.mockReset();
  toasts.success.mockReset();
  toasts.error.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('useTelemetry and useNetworkStatus', () => {
  test('five reads, mapped; the network reads as live', async () => {
    const chain = fakePublicClient(poolReads());
    network = createTestNetwork({ publicClient: chain.publicClient });
    const { result } = renderHook(
      () => ({ telemetry: useTelemetry(), status: useNetworkStatus() }),
      {
        wrapper,
      },
    );
    expect(result.current.telemetry.isLoading).toBe(true);
    await waitFor(() => expect(result.current.telemetry.data).toBeDefined());

    expect(result.current.telemetry.data).toEqual({
      observations: [
        { timestamp: 100, tick: 10, feeGrowth0X64: 1n, feeGrowth1X64: 2n },
        { timestamp: 101, tick: 30, feeGrowth0X64: 3n, feeGrowth1X64: 4n },
      ],
      latestTick: 30,
      twapTick: 20,
      hasTwap: true,
      observationCount: 2,
      autoQueueLength: 1,
      nextId: 4n,
    });
    expect(chain.calls.sort()).toEqual([
      `autoQueueLength(${sepolia.demoPool.poolId})`,
      'nextId()',
      `observationCount(${sepolia.demoPool.poolId})`,
      `observe(${sepolia.demoPool.poolId},64)`,
      `twapTick(${sepolia.demoPool.poolId})`,
    ]);
    expect(result.current.status).toEqual({
      kind: 'live',
      tone: 'positive',
      label: 'Live on-chain',
    });
  });

  test('the history holds 512 prices (Telemetry.CARDINALITY)', () => {
    expect(HISTORY_CAPACITY).toBe(512);
  });

  test('a network with no contracts reads nothing and says so', () => {
    const chain = fakePublicClient(poolReads());
    network = createTestNetwork({ chainId: 130, isReady: false, publicClient: chain.publicClient });
    const { result } = renderHook(
      () => ({ telemetry: useTelemetry(), status: useNetworkStatus() }),
      {
        wrapper,
      },
    );
    expect(result.current.status.kind).toBe('not-deployed');
    expect(result.current.telemetry.isLoading).toBe(false);
    expect(result.current.telemetry.data).toBeUndefined();
    expect(chain.calls).toEqual([]);
  });
});

describe('usePositions', () => {
  test('waits for nextId, then shows the read-only fallback', async () => {
    const chain = fakePublicClient(poolReads());
    network = createTestNetwork({ publicClient: chain.publicClient });
    const { result } = renderHook(() => usePositions(), { wrapper });

    expect(result.current.isLoadingFirst).toBe(true);
    expect(result.current.nextId).toBeNull();
    await waitFor(() => expect(result.current.data).toBeDefined());

    expect(result.current.nextId).toBe(4n);
    expect(result.current.isLoadingFirst).toBe(false);
    expect(result.current.data?.showingDemoFallback).toBe(true);
    expect(result.current.data?.positions.map((position) => position.id)).toEqual([1n, 2n, 3n]);
    expect(chain.count('getPosition')).toBe(3);
  });

  test('a new position elsewhere (only nextId changed) keeps the list on screen', async () => {
    let nextId = 4n;
    let gate: Promise<void> | null = null;
    const base = poolReads();
    const chain = fakePublicClient({
      ...base,
      nextId: () => nextId,
      getPosition: async (args) => {
        if (gate) await gate;
        return base.getPosition?.(args);
      },
    });
    network = createTestNetwork({ publicClient: chain.publicClient });
    const { result } = renderHook(() => usePositions(), { wrapper });
    await waitFor(() => expect(result.current.data).toBeDefined());
    const first = result.current.data;

    const scan = deferred<void>();
    gate = scan.promise;
    nextId = 5n;
    await act(() => cache.invalidateQueries({ queryKey: ['pool-telemetry'] }));
    await waitFor(() => expect(result.current.nextId).toBe(5n));

    // The new scan is still running: the previous list is what the screen has.
    expect(result.current.data).toBe(first);
    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.isLoadingFirst).toBe(false);

    scan.resolve();
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(false));
    expect(result.current.data?.positions).toHaveLength(3);
    expect(chain.calls).toContain('getPosition(4)');
  });

  test('any other change (a pin) starts from the skeleton, as before', async () => {
    let gate: Promise<void> | null = null;
    const base = poolReads();
    const chain = fakePublicClient({
      ...base,
      getPosition: async (args) => {
        if (gate) await gate;
        return base.getPosition?.(args);
      },
    });
    network = createTestNetwork({ publicClient: chain.publicClient });
    const { result } = renderHook(() => usePositions(), { wrapper });
    await waitFor(() => expect(result.current.data).toBeDefined());

    const scan = deferred<void>();
    gate = scan.promise;
    act(() => pinPosition(pinScopeOf(sepolia), 2n));
    expect(result.current.pinnedIds).toEqual([2n]);
    expect(result.current.data).toBeUndefined();
    expect(result.current.isLoadingFirst).toBe(true);

    scan.resolve();
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.showingDemoFallback).toBe(false);
    expect(result.current.data?.positions.map((position) => position.id)).toEqual([2n]);
  });

  test("a connected wallet's own positions; the key carries the wallet", async () => {
    wallet.state = { isConnected: true, address: BOB, chainId: 1301 };
    const chain = fakePublicClient(poolReads());
    network = createTestNetwork({ publicClient: chain.publicClient });
    const { result } = renderHook(() => usePositions(), { wrapper });
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.showingDemoFallback).toBe(false);
    expect(result.current.data?.positions.map((position) => position.id)).toEqual([3n, 2n, 1n]);
    const keys = cache
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey);
    expect(keys).toContainEqual([
      'positions-manager',
      1301,
      sepolia.rpcUrl,
      sepolia.leashHook,
      BOB,
      [],
      '4',
    ]);
  });
});

describe('useCompare', () => {
  const render = (initial?: SandboxState) =>
    renderHook(({ sandbox }: { sandbox?: SandboxState }) => useCompare(sandbox), {
      wrapper,
      initialProps: { sandbox: initial },
    });

  test('loading, then rows in contract order with the derived figures', async () => {
    const chain = fakePublicClient(poolReads());
    network = createTestNetwork({ publicClient: chain.publicClient });
    const { result } = render();

    expect(result.current.view).toBe('loading');
    expect(result.current.rows).toBeUndefined();
    await waitFor(() => expect(result.current.view).toBe('rows'));

    expect(result.current.candidates).toEqual([
      sepolia.strategies.hold,
      sepolia.strategies.trailing,
      sepolia.strategies.volatility,
    ]);
    expect(result.current.rows?.map((row) => row.strategy)).toEqual(result.current.candidates);
    expect(result.current.rows?.map((row) => row.isLeader)).toEqual([false, false, true]);
    expect(result.current.rows?.map((row) => row.delta.pctText)).toEqual([
      '0.00%',
      '+0.50%',
      '+1.00%',
    ]);
    expect(result.current).toMatchObject({
      steps: 63,
      minWindow: 2,
      maxSafeWindow: 171,
      displayWindow: 64,
      isValid: true,
      canQuery: true,
      validation: {},
      sandbox: DEFAULT_SANDBOX,
    });
    expect(chain.count('compare')).toBe(1);
    // The key is the old one: network, backtester, pool, candidates, rules, range, window, count.
    const keys = cache
      .getQueryCache()
      .getAll()
      .map((query) => query.queryKey);
    expect(keys).toContainEqual([
      'backtester-compare',
      1301,
      sepolia.rpcUrl,
      sepolia.backtester,
      sepolia.demoPool.poolId,
      result.current.candidates,
      DEFAULT_GUARDRAILS,
      -120,
      120,
      64,
      2,
    ]);
  });

  test('follows the shared sandbox from the store', async () => {
    const chain = fakePublicClient(poolReads());
    network = createTestNetwork({ publicClient: chain.publicClient });
    const { result } = render();
    await waitFor(() => expect(result.current.view).toBe('rows'));
    act(() => updateSandbox({ tickLower: -240, tickUpper: 240 }));
    await waitFor(() => expect(chain.count('compare')).toBe(2));
    expect(chain.calls[chain.calls.length - 1]).toContain(',-240,240,64');
  });

  test('a window above the safe limit is sent capped, and shown capped', async () => {
    const chain = fakePublicClient(poolReads());
    network = createTestNetwork({ publicClient: chain.publicClient });
    const { result } = render({ ...DEFAULT_SANDBOX, window: 400 });
    await waitFor(() => expect(result.current.view).toBe('rows'));
    expect(result.current.displayWindow).toBe(171);
    expect(result.current.sandbox.window).toBe(400);
    expect(chain.calls.find((call) => call.startsWith('compare('))).toMatch(/,-120,120,171\)$/);
  });

  test('while a new replay loads the previous rows stay, flagged as placeholder', async () => {
    let gate: Promise<void> | null = null;
    const base = poolReads();
    const chain = fakePublicClient({
      ...base,
      compare: async (args) => {
        if (gate) await gate;
        return base.compare?.(args);
      },
    });
    network = createTestNetwork({ publicClient: chain.publicClient });
    const { result, rerender } = render();
    await waitFor(() => expect(result.current.view).toBe('rows'));
    const before = result.current.data;

    const replay = deferred<void>();
    gate = replay.promise;
    rerender({ sandbox: { ...DEFAULT_SANDBOX, window: 100 } });
    await waitFor(() => expect(chain.count('compare')).toBe(2));
    expect(result.current.view).toBe('rows');
    expect(result.current.data).toBe(before);
    expect(result.current.isPlaceholderData).toBe(true);

    replay.resolve();
    await waitFor(() => expect(result.current.isPlaceholderData).toBe(false));
    expect(result.current.view).toBe('rows');
  });

  test('an invalid sandbox shows no rows and asks nothing', async () => {
    const chain = fakePublicClient(poolReads());
    network = createTestNetwork({ publicClient: chain.publicClient });
    const { result, rerender } = render();
    await waitFor(() => expect(result.current.view).toBe('rows'));

    rerender({ sandbox: { ...DEFAULT_SANDBOX, tickLower: 120, tickUpper: 120 } });
    expect(result.current.view).toBe('invalid');
    expect(result.current.isValid).toBe(false);
    expect(result.current.canQuery).toBe(false);
    expect(Object.keys(result.current.validation).length).toBeGreaterThan(0);
    // The rows of the last valid sandbox are not offered as if they were current.
    expect(result.current.rows).toBeUndefined();
    expect(chain.count('compare')).toBe(1);

    rerender({ sandbox: DEFAULT_SANDBOX });
    expect(result.current.view).toBe('rows');
    expect(chain.count('compare')).toBe(1);
  });

  test('rows never outlive their network: another backtester starts from loading', async () => {
    let gate: Promise<void> | null = null;
    const base = poolReads();
    const chain = fakePublicClient({
      ...base,
      compare: async (args) => {
        if (gate) await gate;
        return base.compare?.(args);
      },
    });
    network = createTestNetwork({ publicClient: chain.publicClient });
    const { result, rerender } = render();
    await waitFor(() => expect(result.current.view).toBe('rows'));

    const replay = deferred<void>();
    gate = replay.promise;
    network = createTestNetwork({
      publicClient: chain.publicClient,
      manifest: { ...sepolia, backtester: sepolia.swapRouter },
    });
    rerender({ sandbox: undefined });
    expect(result.current.view).toBe('loading');
    expect(result.current.rows).toBeUndefined();
    expect(result.current.isPlaceholderData).toBe(false);

    replay.resolve();
    await waitFor(() => expect(result.current.view).toBe('rows'));
  });

  test('a network with no contracts: not-ready, nothing asked', () => {
    const chain = fakePublicClient(poolReads());
    network = createTestNetwork({ chainId: 130, isReady: false, publicClient: chain.publicClient });
    const { result } = render();
    expect(result.current.view).toBe('not-ready');
    expect(result.current.rows).toBeUndefined();
    expect(chain.calls).toEqual([]);
  });

  test('no backtester on the network: empty, nothing asked for the comparison', async () => {
    const chain = fakePublicClient(poolReads());
    network = createTestNetwork({
      publicClient: chain.publicClient,
      manifest: { ...sepolia, backtester: '0x0000000000000000000000000000000000000000' },
    });
    const { result } = render();
    await waitFor(() => expect(chain.count('nextId')).toBe(1));
    expect(result.current.view).toBe('empty');
    expect(result.current.canQuery).toBe(false);
    expect(chain.count('compare')).toBe(0);
  });

  test('a failed replay is an error after one retry', async () => {
    const chain = fakePublicClient(
      poolReads({
        compare: () => {
          throw new Error('execution reverted: NotEnoughHistory()');
        },
      }),
    );
    network = createTestNetwork({ publicClient: chain.publicClient });
    const { result } = render();
    await waitFor(() => expect(result.current.view).toBe('error'), { timeout: 4000 });
    expect(chain.count('compare')).toBe(2);
    expect(result.current.rows).toBeUndefined();
    expect(String(result.current.error)).toContain('NotEnoughHistory');
  });
});

describe('useTokenBalances and useAuthorFees', () => {
  test('nothing is read without a wallet', () => {
    const chain = fakePublicClient(poolReads());
    network = createTestNetwork({ publicClient: chain.publicClient });
    const { result } = renderHook(() => ({ balances: useTokenBalances(), fees: useAuthorFees() }), {
      wrapper,
    });
    expect(result.current.balances.data).toBeUndefined();
    expect(result.current.balances.isLoading).toBe(false);
    expect(result.current.fees.data).toBeUndefined();
    expect(chain.calls).toEqual([]);
  });

  test('with a wallet: two balances, two allowances for LeashHook, two claimable fees', async () => {
    wallet.state = { isConnected: true, address: ALICE, chainId: 1301 };
    const chain = fakePublicClient(
      poolReads({
        balanceOf: ([owner]) => (owner === ALICE ? 7n : 0n),
        allowance: ([, spender]) => (spender === sepolia.leashHook ? 9n : 0n),
        owed: ([, currency]) => (currency === sepolia.demoPool.currency0 ? 3n : 4n),
        getBalance: () => 11n,
      }),
    );
    network = createTestNetwork({ publicClient: chain.publicClient });
    const { result } = renderHook(() => ({ balances: useTokenBalances(), fees: useAuthorFees() }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.balances.data).toBeDefined());
    await waitFor(() => expect(result.current.fees.data).toBeDefined());
    expect(result.current.balances.data).toEqual({ bal0: 7n, bal1: 7n, allow0: 9n, allow1: 9n });
    expect(result.current.fees.data).toEqual({ owed0: 3n, owed1: 4n });
    expect(chain.count('getBalance')).toBe(0);
  });
});

describe('useStrategyFee', () => {
  const ZERO_ADDRESS: Address = '0x0000000000000000000000000000000000000000';
  /** The registry as the hook answers it: (author, perfFeeBps, wins, ties, losses). */
  const registry = (fees: Record<string, number>) =>
    poolReads({
      strategies: ([strategy]) => {
        const fee = fees[String(strategy).toLowerCase()];
        return fee === undefined ? [ZERO_ADDRESS, 0, 0, 0, 0] : [ALICE, fee, 3, 1, 2];
      },
    });

  test('one read of LeashHook.strategies, with no wallet and no comparison', async () => {
    const chain = fakePublicClient(registry({ [sepolia.strategies.trailing.toLowerCase()]: 1500 }));
    network = createTestNetwork({ publicClient: chain.publicClient });
    const { result } = renderHook(() => useStrategyFee(sepolia.strategies.trailing), { wrapper });

    expect(result.current.isLoading).toBe(true);
    expect(result.current.perfFeeBps).toBeUndefined();
    await waitFor(() => expect(result.current.data).toBeDefined());

    expect(result.current.data).toEqual({ perfFeeBps: 1500, author: ALICE, registered: true });
    expect(result.current.perfFeeBps).toBe(1500);
    expect(chain.calls).toEqual([`strategies(${sepolia.strategies.trailing})`]);
  });

  test('a registered strategy that takes nothing reads as 0, not as unknown', async () => {
    const chain = fakePublicClient(registry({ [sepolia.strategies.hold.toLowerCase()]: 0 }));
    network = createTestNetwork({ publicClient: chain.publicClient });
    const { result } = renderHook(() => useStrategyFee(sepolia.strategies.hold), { wrapper });
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.perfFeeBps).toBe(0);
  });

  test('a strategy the hook does not know has no fee to show', async () => {
    const chain = fakePublicClient(registry({}));
    network = createTestNetwork({ publicClient: chain.publicClient });
    const { result } = renderHook(() => useStrategyFee(BOB), { wrapper });
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data).toEqual({
      perfFeeBps: 0,
      author: ZERO_ADDRESS,
      registered: false,
    });
    expect(result.current.perfFeeBps).toBeUndefined();
  });

  test('each strategy is its own query; the address case does not matter', async () => {
    const chain = fakePublicClient(
      registry({
        [sepolia.strategies.trailing.toLowerCase()]: 1500,
        [sepolia.strategies.volatility.toLowerCase()]: 1250,
      }),
    );
    network = createTestNetwork({ publicClient: chain.publicClient });
    const { result, rerender } = renderHook(
      ({ strategy }: { strategy: Address }) => useStrategyFee(strategy),
      { wrapper, initialProps: { strategy: sepolia.strategies.trailing } },
    );
    await waitFor(() => expect(result.current.perfFeeBps).toBe(1500));

    rerender({ strategy: sepolia.strategies.volatility });
    // The fee of the strategy before is never shown for the new one.
    expect(result.current.perfFeeBps).toBeUndefined();
    await waitFor(() => expect(result.current.perfFeeBps).toBe(1250));

    rerender({ strategy: sepolia.strategies.trailing.toLowerCase() as Address });
    expect(result.current.perfFeeBps).toBe(1500);
    expect(chain.count('strategies')).toBe(2);
  });

  test('nothing is read without a strategy address or on a network with no contracts', () => {
    const chain = fakePublicClient(registry({}));
    network = createTestNetwork({ publicClient: chain.publicClient });
    const none = renderHook(() => useStrategyFee(undefined), { wrapper });
    const zero = renderHook(() => useStrategyFee(ZERO_ADDRESS), { wrapper });
    expect(none.result.current.isLoading).toBe(false);
    expect(none.result.current.perfFeeBps).toBeUndefined();
    expect(zero.result.current.isLoading).toBe(false);

    network = createTestNetwork({ chainId: 130, isReady: false, publicClient: chain.publicClient });
    const idle = renderHook(() => useStrategyFee(sepolia.strategies.trailing), { wrapper });
    expect(idle.result.current.isLoading).toBe(false);
    expect(idle.result.current.data).toBeUndefined();
    expect(chain.calls).toEqual([]);
  });

  test('a failed read is an error after two retries, and names no fee', async () => {
    const chain = fakePublicClient(
      poolReads({
        strategies: () => {
          throw new Error('Failed to fetch');
        },
      }),
    );
    network = createTestNetwork({ publicClient: chain.publicClient });
    const { result } = renderHook(() => useStrategyFee(sepolia.strategies.trailing), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true), { timeout: 4000 });
    expect(chain.count('strategies')).toBe(3);
    expect(result.current.perfFeeBps).toBeUndefined();
  });
});

describe('useTransaction', () => {
  const steps = () => [
    {
      label: 'Rebalance now',
      call: contractCall({
        address: sepolia.leashHook,
        abi: leashHookAbi,
        functionName: 'poke',
        args: [1n],
      }),
    },
  ];
  const publicClient = fakePublicClient({}).publicClient;
  Object.assign(publicClient, {
    waitForTransactionReceipt: async () => ({ status: 'success' }),
  });
  const onSepolia = () => createTestNetwork({ publicClient });
  const onAnvil = () => createTestNetwork({ chainId: 31337, publicClient });

  beforeEach(() => {
    wallet.state = { isConnected: true, address: ALICE, chainId: 1301 };
    // The runner invalidates the app's own client; nothing is mounted on it here.
    vi.spyOn(appQueryClient, 'invalidateQueries').mockResolvedValue(undefined);
  });

  test('runs on the selected network and shows the result inline, without a toast', async () => {
    network = onSepolia();
    const { result } = renderHook(() => useTransaction('positions'), { wrapper });
    expect(result.current.state.phase).toBe('idle');
    expect(result.current.isRunning).toBe(false);

    let outcome: Awaited<ReturnType<typeof result.current.run>> | undefined;
    await act(async () => {
      outcome = await result.current.run({ steps: steps(), key: 'poke-1' });
    });
    expect(outcome?.ok).toBe(true);
    expect(wallet.writeContract.mock.calls[0]?.[0]).toMatchObject({ chainId: 1301 });
    expect(result.current.state).toMatchObject({ phase: 'success', key: 'poke-1' });
    expect(toasts.success).not.toHaveBeenCalled();

    act(() => result.current.reset());
    expect(result.current.state.phase).toBe('idle');
  });

  test('the result is still there after leaving the screen and coming back', async () => {
    network = onSepolia();
    const first = renderHook(() => useTransaction('positions'), { wrapper });
    await act(async () => {
      await first.result.current.run({ steps: steps() });
    });
    first.unmount();
    const second = renderHook(() => useTransaction('positions'), { wrapper });
    expect(second.result.current.state.phase).toBe('success');
  });

  test('a finished run is forgotten for good when the network changes', async () => {
    network = onSepolia();
    const { result, rerender } = renderHook(() => useTransaction('positions'), { wrapper });
    await act(async () => {
      await result.current.run({ steps: steps() });
    });
    expect(result.current.state.phase).toBe('success');

    network = onAnvil();
    rerender();
    expect(result.current.state.phase).toBe('idle');
    network = onSepolia();
    rerender();
    expect(result.current.state.phase).toBe('idle');
    expect(getTransactionState('positions').phase).toBe('idle');
  });

  test('a run in flight keeps the channel busy across a network change, then ends as a toast', async () => {
    const sent = deferred<`0x${string}`>();
    wallet.writeContract.mockReset().mockReturnValue(sent.promise);
    network = onSepolia();
    const { result, rerender } = renderHook(() => useTransaction('positions'), { wrapper });
    let run: ReturnType<typeof result.current.run> | undefined;
    act(() => {
      run = result.current.run({ steps: steps(), successMessage: 'Position #1 rebalanced.' });
    });
    await waitFor(() => expect(result.current.isRunning).toBe(true));

    network = onAnvil();
    rerender();
    // Still busy, and the run is shown: a second submit would be refused.
    expect(result.current.isRunning).toBe(true);
    expect(result.current.state.phase).toBe('running');

    await act(async () => {
      sent.resolve(HASH);
      await run;
    });
    expect(result.current.isRunning).toBe(false);
    expect(result.current.state.phase).toBe('idle');
    expect(toasts.success.mock.calls).toEqual([['Position #1 rebalanced.']]);
    await waitFor(() => expect(getTransactionState('positions').phase).toBe('idle'));
  });

  test('useWalletReadiness: connected, right chain, live network', () => {
    network = onSepolia();
    const { result, rerender } = renderHook(() => useWalletReadiness(), { wrapper });
    expect(result.current).toEqual({
      address: ALICE,
      isConnected: true,
      walletChainId: 1301,
      wrongNetwork: false,
      canSend: true,
    });

    wallet.state = { isConnected: true, address: ALICE, chainId: 1 };
    rerender();
    expect(result.current).toMatchObject({ wrongNetwork: true, canSend: false, walletChainId: 1 });

    wallet.state = { isConnected: false, address: undefined, chainId: undefined };
    rerender();
    expect(result.current).toMatchObject({
      isConnected: false,
      wrongNetwork: false,
      canSend: false,
    });

    wallet.state = { isConnected: true, address: ALICE, chainId: 130 };
    network = createTestNetwork({ chainId: 130, isReady: false, publicClient });
    rerender();
    expect(result.current).toMatchObject({ wrongNetwork: false, canSend: false });
  });
});
