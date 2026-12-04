import { type Address, type PublicClient, zeroAddress } from 'viem';
import { describe, expect, test, vi } from 'vitest';
import { DEPLOYMENTS } from '../generated/deployments';
import { DEFAULT_GUARDRAILS } from '../lib/guardrails';
import {
  bestStrategyOf,
  type CompareRow,
  candidateAddressesOf,
  effectiveWindowFor,
  fetchCompare,
  MAX_COMPARISON_STEPS,
  MIN_COMPARE_WINDOW,
  maxAbsDeltaBpsOf,
  maxSafeWindowFor,
  scoreCompareRows,
} from './compare';

const HOLD: Address = '0x00000000000000000000000000000000000000A1';
const TRAILING: Address = '0x00000000000000000000000000000000000000b2';
const VOLATILITY: Address = '0x00000000000000000000000000000000000000C3';
const E16 = 10n ** 16n;
const BENCH = 2000n * E16; // 20 tokens

function row(strategy: Address, strategyValue: bigint, benchmarkValue = BENCH): CompareRow {
  return {
    strategy,
    author: zeroAddress,
    perfFeeBps: 1000,
    liveWins: 0,
    liveTies: 0,
    liveLosses: 0,
    replay: {
      strategyValue,
      benchmarkValue,
      steps: 63,
      moves: 2,
      rejected: 1,
      finalLower: 60,
      finalUpper: 300,
    },
  };
}

describe('candidates', () => {
  test('hold, trailing, volatility, in that order', () => {
    expect(
      candidateAddressesOf({ volatility: VOLATILITY, hold: HOLD, trailing: TRAILING }),
    ).toEqual([HOLD, TRAILING, VOLATILITY]);
  });

  test('an unset strategy is left out', () => {
    expect(
      candidateAddressesOf({ hold: HOLD, trailing: zeroAddress, volatility: VOLATILITY }),
    ).toEqual([HOLD, VOLATILITY]);
    expect(
      candidateAddressesOf({ hold: zeroAddress, trailing: zeroAddress, volatility: zeroAddress }),
    ).toEqual([]);
  });

  test('Unichain Sepolia has all three', () => {
    expect(candidateAddressesOf(DEPLOYMENTS[1301].strategies)).toHaveLength(3);
  });
});

describe('history window', () => {
  test('the longest window the contract accepts: the golden vector', () => {
    expect(MAX_COMPARISON_STEPS).toBe(512);
    expect(MIN_COMPARE_WINDOW).toBe(2);
    expect([0, 1, 2, 3, 4, 8].map(maxSafeWindowFor)).toEqual([512, 512, 257, 171, 129, 65]);
  });

  test('candidates x (window - 1) never exceeds 512', () => {
    for (let candidates = 1; candidates <= 8; candidates++) {
      const window = maxSafeWindowFor(candidates);
      expect(candidates * (window - 1)).toBeLessThanOrEqual(512);
    }
  });

  test('the window sent is the chosen one, capped', () => {
    expect(effectiveWindowFor(64, 3)).toBe(64);
    expect(effectiveWindowFor(171, 3)).toBe(171);
    expect(effectiveWindowFor(172, 3)).toBe(171);
    expect(effectiveWindowFor(512, 3)).toBe(171);
    expect(effectiveWindowFor(512, 1)).toBe(512);
    expect(effectiveWindowFor(2, 3)).toBe(2);
  });
});

describe('leader and bars', () => {
  test('the golden vector: 20 / 20.10 / 19.96 against 20', () => {
    const scored = scoreCompareRows([
      row(HOLD, 2000n * E16),
      row(TRAILING, 2010n * E16),
      row(VOLATILITY, 1996n * E16),
    ]);

    expect(scored.map((item) => item.strategy)).toEqual([HOLD, TRAILING, VOLATILITY]);
    expect(scored.map((item) => item.delta)).toEqual([
      { pctText: '0.00%', bpsText: '0.0 bps', sign: 'flat' },
      { pctText: '+0.50%', bpsText: '+50.0 bps', sign: 'pos' },
      { pctText: '-0.20%', bpsText: '-20.0 bps', sign: 'neg' },
    ]);
    expect(scored.map((item) => item.diffBps)).toEqual([0, 50, -20]);
    expect(scored.map((item) => item.barWidthPct.toFixed(1))).toEqual(['6.0', '100.0', '40.0']);
    expect(scored.map((item) => item.isLeader)).toEqual([false, true, false]);
  });

  test('rows are never reordered', () => {
    const scored = scoreCompareRows([row(VOLATILITY, 2100n * E16), row(HOLD, 1900n * E16)]);
    expect(scored.map((item) => item.strategy)).toEqual([VOLATILITY, HOLD]);
  });

  test('nobody leads when the best strategy is not ahead of its own benchmark', () => {
    const flat = scoreCompareRows([row(HOLD, BENCH), row(TRAILING, 1990n * E16)]);
    expect(flat.map((item) => item.isLeader)).toEqual([false, false]);
    const losing = scoreCompareRows([row(HOLD, 1990n * E16), row(TRAILING, 1980n * E16)]);
    expect(losing.map((item) => item.isLeader)).toEqual([false, false]);
  });

  test('on a tie the first row leads', () => {
    const rows = [row(HOLD, 2010n * E16), row(TRAILING, 2010n * E16)];
    expect(bestStrategyOf(rows)).toBe(HOLD.toLowerCase());
    expect(scoreCompareRows(rows).map((item) => item.isLeader)).toEqual([true, false]);
  });

  test('no rows: no leader, scale 1', () => {
    expect(bestStrategyOf([])).toBeNull();
    expect(maxAbsDeltaBpsOf([])).toBe(1);
    expect(scoreCompareRows([])).toEqual([]);
  });

  test('the bar scale is the largest difference and never below 1 bps', () => {
    expect(maxAbsDeltaBpsOf([row(HOLD, 2010n * E16), row(TRAILING, 1960n * E16)])).toBe(200);
    // 0.5 bps ahead: the scale stays 1, so the bar is half width.
    const small = scoreCompareRows([row(HOLD, 2000n * E16 + 10n ** 15n)]);
    expect(maxAbsDeltaBpsOf([row(HOLD, 2000n * E16 + 10n ** 15n)])).toBe(1);
    expect(small[0]?.diffBps).toBe(0.5);
    expect(small[0]?.barWidthPct).toBe(50);
  });

  test('a bar is at least 10% wide unless the row is flat', () => {
    const scored = scoreCompareRows([row(HOLD, 2200n * E16), row(TRAILING, 2001n * E16)]);
    expect(scored[0]?.barWidthPct).toBe(100);
    // 5 bps against a scale of 1000 would be 0.5%: floored at 10.
    expect(scored[1]?.barWidthPct).toBe(10);
  });

  test('a benchmark of zero is flat and does not stretch the scale', () => {
    const scored = scoreCompareRows([row(HOLD, 5n, 0n), row(TRAILING, 2010n * E16)]);
    expect(scored[0]).toMatchObject({
      diffBps: 0,
      barWidthPct: 6,
      isLeader: false,
      delta: { pctText: '0.00%', bpsText: '0 bps', sign: 'flat' },
    });
    expect(scored[1]?.barWidthPct).toBe(100);
  });
});

describe('fetchCompare', () => {
  const manifest = DEPLOYMENTS[1301];
  const candidates = candidateAddressesOf(manifest.strategies);

  test('one read with the pool, the candidates, the six rules, the range and the window', async () => {
    const readContract = vi.fn(async (_request: Record<string, unknown>) => [
      {
        strategy: candidates[0],
        author: HOLD,
        perfFeeBps: 0,
        liveWins: 1n,
        liveTies: 2n,
        liveLosses: 3n,
        replay: {
          strategyValue: 2000n * E16,
          benchmarkValue: 2000n * E16,
          steps: 63n,
          moves: 0n,
          rejected: 0n,
          finalLower: -120,
          finalUpper: 120,
        },
      },
    ]);
    const publicClient = { readContract } as unknown as PublicClient;
    const rails = { ...DEFAULT_GUARDRAILS, maxMovesPerDay: 2 };

    const rows = await fetchCompare(publicClient, manifest, candidates, {
      rails,
      tickLower: -120,
      tickUpper: 120,
      window: 64,
    });

    expect(readContract).toHaveBeenCalledTimes(1);
    expect(readContract.mock.calls[0]?.[0]).toMatchObject({
      address: manifest.backtester,
      functionName: 'compare',
      args: [manifest.demoPool.poolId, candidates, rails, -120, 120, 64],
    });
    expect(rows).toEqual([
      {
        strategy: candidates[0],
        author: HOLD,
        perfFeeBps: 0,
        liveWins: 1,
        liveTies: 2,
        liveLosses: 3,
        replay: {
          strategyValue: 2000n * E16,
          benchmarkValue: 2000n * E16,
          steps: 63,
          moves: 0,
          rejected: 0,
          finalLower: -120,
          finalUpper: 120,
        },
      },
    ]);
  });

  test('a revert reaches the caller, for decodeContractError', async () => {
    const publicClient = {
      readContract: vi.fn(async () => {
        throw new Error('execution reverted: NotEnoughHistory()');
      }),
    } as unknown as PublicClient;
    await expect(
      fetchCompare(publicClient, manifest, candidates, {
        rails: DEFAULT_GUARDRAILS,
        tickLower: -120,
        tickUpper: 120,
        window: 64,
      }),
    ).rejects.toThrow('NotEnoughHistory');
  });
});
