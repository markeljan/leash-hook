import { describe, expect, test } from 'vitest';
import { HISTORY_CAPACITY } from '../../data';
import { DEPLOYMENTS } from '../../generated/deployments';
import { displayTickPrice } from '../../lib/display';
import { shortAddress } from '../../lib/format';
import { buildStrategyLookup } from '../../lib/strategies';
import { makePosition, OWNER, STRANGER } from '../positions/testing';
import {
  contractRows,
  explorerLabel,
  hasExplorerLinks,
  poolFeeLabel,
  poolStats,
  positionSummary,
  positionSummaryRow,
  positionsOpened,
  positionsOpenedSentence,
} from './overviewModel';

const ONE = 10n ** 18n;
const sepolia = DEPLOYMENTS[1301];
const lookup = buildStrategyLookup(sepolia.strategies);
const SYMBOLS = { token0Symbol: 'AAA', token1Symbol: 'BBB' };

describe('pool labels', () => {
  test('the fee is the pool fee over 10,000 with two decimals', () => {
    expect(poolFeeLabel(3000)).toBe('0.30% fee');
    expect(poolFeeLabel(500)).toBe('0.05% fee');
    expect(poolFeeLabel(10_000)).toBe('1.00% fee');
  });

  test('the explorer is named as the old strip named it', () => {
    expect(explorerLabel(130)).toBe('Uniscan (Mainnet)');
    expect(explorerLabel(1301)).toBe('Uniscan (Sepolia)');
  });

  test('positions opened is nextId - 1', () => {
    expect(positionsOpened(null)).toBeNull();
    expect(positionsOpened(undefined)).toBeNull();
    expect(positionsOpened(0n)).toBe(0);
    expect(positionsOpened(1n)).toBe(0);
    expect(positionsOpened(4n)).toBe(3);
    expect(positionsOpenedSentence(0)).toBe('None opened yet');
    expect(positionsOpenedSentence(3)).toBe('3 opened so far');
  });
});

describe('poolStats', () => {
  test('four tiles from one telemetry read', () => {
    const stats = poolStats(
      { latestTick: 210, twapTick: -30, hasTwap: true, observationCount: 5, autoQueueLength: 2 },
      SYMBOLS,
    );
    expect(stats).toEqual([
      {
        key: 'price',
        label: 'Current price',
        value: displayTickPrice(210),
        sub: 'BBB per AAA · tick +210',
      },
      {
        key: 'twap',
        label: 'Average price (TWAP)',
        value: displayTickPrice(-30),
        sub: 'tick −30 · active',
        tone: 'cobalt',
      },
      {
        key: 'history',
        label: 'History recorded',
        value: '5',
        unit: `/ ${HISTORY_CAPACITY}`,
        sub: 'closed-block prices',
      },
      { key: 'auto', label: 'On autopilot', value: '2', sub: 'positions in the auto queue' },
    ]);
    expect(HISTORY_CAPACITY).toBe(512);
  });

  test('an average that is not live yet says so, and singulars are singular', () => {
    const stats = poolStats(
      { latestTick: 0, twapTick: 0, hasTwap: false, observationCount: 1, autoQueueLength: 1 },
      SYMBOLS,
    );
    expect(stats[0]?.sub).toBe('BBB per AAA · tick 0');
    expect(stats[1]?.sub).toBe('tick 0 · warming up');
    expect(stats[2]?.sub).toBe('closed-block price');
    expect(stats[3]?.sub).toBe('position in the auto queue');
  });

  test('a pool with no price shows a dash, not a number', () => {
    const stats = poolStats(
      { latestTick: null, twapTick: null, hasTwap: false, observationCount: 0, autoQueueLength: 0 },
      SYMBOLS,
    );
    expect(stats[0]).toMatchObject({ value: '—', sub: 'BBB per AAA · no price yet' });
    expect(stats[1]).toMatchObject({ value: '—', sub: 'no price yet' });
    expect(stats[2]).toMatchObject({ value: '0', sub: 'closed-block prices' });
    expect(stats[3]).toMatchObject({ value: '0', sub: 'positions in the auto queue' });
  });
});

describe('positionSummaryRow', () => {
  const trailing = sepolia.strategies.trailing;

  test('your own automatic position that is ahead', () => {
    const row = positionSummaryRow(
      makePosition({
        id: 6n,
        strategy: trailing,
        autoRebalance: true,
        actualValue: 1_010n * ONE,
        benchValue: 1_000n * ONE,
      }),
      OWNER,
      lookup,
    );
    expect(row).toEqual({
      id: 6n,
      title: '#6 · TrailingRange',
      sub: 'Yours · on autopilot',
      delta: '+1.00%',
      sign: 'pos',
      isYours: true,
    });
  });

  test("someone else's manual position that is behind uses a real minus", () => {
    const row = positionSummaryRow(
      makePosition({
        id: 12n,
        owner: STRANGER,
        strategy: sepolia.strategies.hold,
        actualValue: 995n * ONE,
        benchValue: 1_000n * ONE,
      }),
      OWNER,
      lookup,
    );
    expect(row.title).toBe('#12 · Hold');
    expect(row.sub).toBe(`${shortAddress(STRANGER)} · manual`);
    expect(row.delta).toBe('−0.50%');
    expect(row.sign).toBe('neg');
    expect(row.isYours).toBe(false);
  });

  test('ownership ignores letter case, and no wallet owns nothing', () => {
    const position = makePosition({ owner: OWNER });
    expect(positionSummaryRow(position, OWNER.toLowerCase() as typeof OWNER, lookup).isYours).toBe(
      true,
    );
    expect(positionSummaryRow(position, undefined, lookup).sub).toBe(
      `${shortAddress(OWNER)} · manual`,
    );
    expect(positionSummaryRow(position, null, lookup).isYours).toBe(false);
  });

  test('level with the benchmark is flat; an unread value is a dash', () => {
    expect(positionSummaryRow(makePosition(), undefined, lookup)).toMatchObject({
      delta: '0.00%',
      sign: 'flat',
    });
    expect(
      positionSummaryRow(makePosition({ actualValue: null }), undefined, lookup),
    ).toMatchObject({ delta: '—', sign: 'unknown' });
  });

  test('an unknown strategy still gets a name', () => {
    expect(positionSummaryRow(makePosition({ id: 7n }), undefined, lookup).title).toBe(
      '#7 · Custom',
    );
  });
});

describe('positionSummary', () => {
  test('keeps the order it is given and says how many it left out', () => {
    const positions = [9n, 8n, 7n, 6n, 5n, 4n, 3n].map((id) => makePosition({ id }));
    const summary = positionSummary(positions, OWNER, lookup);
    expect(summary.rows.map((row) => row.id)).toEqual([9n, 8n, 7n, 6n, 5n]);
    expect(summary.hidden).toBe(2);
    expect(positionSummary(positions.slice(0, 2), OWNER, lookup).hidden).toBe(0);
    expect(positionSummary([], OWNER, lookup)).toEqual({ rows: [], hidden: 0 });
  });
});

describe('contractRows', () => {
  test('the seven contracts of the manifest, in order, each with its explorer page', () => {
    const rows = contractRows(sepolia);
    expect(rows.map((row) => [row.label, row.address])).toEqual([
      ['LeashHook', sepolia.leashHook],
      ['Backtester', sepolia.backtester],
      ['PoolManager', sepolia.poolManager],
      ['Hold strategy', sepolia.strategies.hold],
      ['TrailingRange strategy', sepolia.strategies.trailing],
      ['VolatilityWidth strategy', sepolia.strategies.volatility],
      ['Demo swap router', sepolia.swapRouter],
    ]);
    for (const row of rows) {
      expect(row.deployed).toBe(true);
      expect(row.href).toBe(`${sepolia.explorerUrl}/address/${row.address}`);
    }
    expect(hasExplorerLinks(rows)).toBe(true);
  });

  test('a zero address is "not deployed" and has no link', () => {
    const zero = `0x${'00'.repeat(20)}` as const;
    const partialMainnet = { ...DEPLOYMENTS[130], deployed: false, leashHook: zero };
    const rows = contractRows(partialMainnet);
    const hook = rows.find((row) => row.key === 'leashHook');
    expect(hook).toMatchObject({ deployed: false, href: null });
    // The pool manager exists on mainnet already, so the card still links to the explorer.
    const manager = rows.find((row) => row.key === 'poolManager');
    expect(manager?.deployed).toBe(true);
    expect(manager?.href).toBe(
      `${partialMainnet.explorerUrl}/address/${partialMainnet.poolManager}`,
    );
  });

  test('a network without an explorer lists addresses with no links', () => {
    const rows = contractRows({ ...sepolia, explorerUrl: '' });
    expect(rows.every((row) => row.href === null)).toBe(true);
    expect(rows.every((row) => row.deployed)).toBe(true);
    expect(hasExplorerLinks(rows)).toBe(false);
  });

  test('an overridden hook address is the one linked', () => {
    const rows = contractRows({ ...sepolia, leashHook: STRANGER });
    expect(rows[0]?.href).toBe(`${sepolia.explorerUrl}/address/${STRANGER}`);
  });
});
