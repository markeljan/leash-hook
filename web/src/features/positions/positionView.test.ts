import { describe, expect, test, vi } from 'vitest';
import type { PositionsData } from '../../data';
import {
  bpsToPercentInput,
  compactSummary,
  currentRangeSentence,
  defaultMigrateTarget,
  feeAmountText,
  firstInvalidRail,
  guardrailChips,
  idleAmountText,
  LOOKUP_BELOW_ONE,
  LOOKUP_NOT_A_NUMBER,
  movesText,
  parseLookup,
  percentInputToBps,
  pillViews,
  positionStatus,
  rangeTrackView,
  withdrawEstimate,
  worthView,
} from './positionView';
import { makePosition } from './testing';

vi.mock('../../wallet', () => ({
  writeContract: vi.fn(),
  switchChain: vi.fn(),
  getWalletState: vi.fn(),
  subscribeWallet: vi.fn(),
  useWallet: vi.fn(),
}));

const ONE = 10n ** 18n;
const DAY_MS = 86_400_000;

describe('parseLookup (legacy E.5 rules)', () => {
  test('digits only, after trimming', () => {
    expect(parseLookup(' 12 ')).toEqual({ ok: true, id: 12n });
    expect(parseLookup('007')).toEqual({ ok: true, id: 7n });
  });

  test.each(['', '  ', 'abc', '1.5', '-1', '+2', '1e3', '0x10', '1 2'])(
    '%j is not a position number',
    (input) => {
      expect(parseLookup(input)).toEqual({ ok: false, message: LOOKUP_NOT_A_NUMBER });
    },
  );

  test('zero is below the first position', () => {
    expect(parseLookup('0')).toEqual({ ok: false, message: LOOKUP_BELOW_ONE });
    expect(parseLookup('000')).toEqual({ ok: false, message: LOOKUP_BELOW_ONE });
  });

  test('a number too big for a JS number stays exact', () => {
    expect(parseLookup('90071992547409931')).toEqual({ ok: true, id: 90071992547409931n });
  });
});

describe('pillViews', () => {
  const mine = makePosition({ id: 8n, autoRebalance: true });
  const data: PositionsData = {
    positions: [mine],
    seededPills: [
      { id: 5n, strategy: mine.strategy, autoRebalance: false, rebalanced: false },
      { id: 8n, strategy: mine.strategy, autoRebalance: true, rebalanced: true },
    ],
    showingDemoFallback: false,
  };

  test('plain numbers while the list has not loaded; a pinned one already counts as shown', () => {
    const pills = pillViews(undefined, [4n, 5n], [5n]);
    expect(pills.map((p) => [p.id, p.strategy, p.pinned, p.shown, p.missing])).toEqual([
      [4n, null, false, false, false],
      [5n, null, true, true, false],
    ]);
  });

  test('the first live positions; pressed means its card is in the list', () => {
    const pills = pillViews(data, [], []);
    expect(pills.map((p) => [p.id, p.autoRebalance, p.pinned, p.shown])).toEqual([
      [5n, false, false, false],
      [8n, true, false, true],
    ]);
  });

  test('a pinned number outside the first five gets its own pill', () => {
    const far = makePosition({ id: 31n });
    const pills = pillViews({ ...data, positions: [far, mine] }, [], [31n]);
    expect(pills.at(-1)).toEqual({
      id: 31n,
      strategy: far.strategy,
      autoRebalance: false,
      pinned: true,
      shown: true,
      missing: false,
    });
  });

  test('a pinned number with no live position is marked, once the list has loaded', () => {
    const pills = pillViews(data, [], [99n]);
    expect(pills.at(-1)).toMatchObject({ id: 99n, pinned: true, shown: false, missing: true });
    expect(pillViews(undefined, [], [99n]).at(-1)).toMatchObject({ missing: false, shown: true });
  });

  test('a pinned live position is not listed twice', () => {
    expect(pillViews(data, [], [8n]).map((p) => p.id)).toEqual([5n, 8n]);
    expect(pillViews(data, [], [8n])[1]).toMatchObject({ pinned: true, shown: true });
  });
});

describe('positionStatus (legacy C.7, first match wins)', () => {
  test('move and allowed: a move is ready', () => {
    const position = makePosition({
      preview: { status: 'ready', move: true, allowed: true, newLower: -60, newUpper: 300 },
    });
    expect(positionStatus(position, true)).toEqual({
      kind: 'move-ready',
      text: 'A move is ready: −60 to +300',
      summary: 'a move is ready: −60 to +300',
      proposed: { lower: -60, upper: 300, blocked: false },
    });
  });

  test('move but not allowed: blocked by the rules, yours or the owner’s', () => {
    const position = makePosition({
      preview: { status: 'ready', move: true, allowed: false, newLower: 240, newUpper: 600 },
    });
    expect(positionStatus(position, true)).toMatchObject({
      kind: 'blocked',
      text: 'Blocked by your rules: +240 to +600',
      proposed: { lower: 240, upper: 600, blocked: true },
    });
    expect(positionStatus(position, false).text).toBe("Blocked by the owner's rules: +240 to +600");
    expect(positionStatus(position, false).summary).toBe(
      "a move to +240 to +600 is blocked by the owner's rules",
    );
  });

  test('no closed block yet', () => {
    const position = makePosition({ preview: { status: 'no_closed_block' } });
    expect(positionStatus(position, true)).toMatchObject({
      kind: 'waiting',
      text: 'Waiting for a closed block',
      proposed: null,
    });
  });

  test('nothing to do, after the range has moved', () => {
    const position = makePosition({ tickLower: 240, tickUpper: 600 });
    expect(positionStatus(position, true)).toMatchObject({
      kind: 'settled-moved',
      text: 'Moved on its own. In position.',
      summary: 'moved on its own, in position',
    });
  });

  test('nothing to do, never moved; an unreadable preview counts as that too', () => {
    expect(positionStatus(makePosition(), true)).toMatchObject({
      kind: 'settled',
      text: 'No move needed',
      summary: 'no move needed',
    });
    const failed = makePosition({ preview: { status: 'error', message: 'boom' } });
    expect(positionStatus(failed, true).kind).toBe('settled');
  });
});

describe('movesText (legacy C.8, the UTC day correction)', () => {
  const now = 20_000 * DAY_MS + 3_600_000;

  test('same UTC day: the contract counter stands', () => {
    const position = makePosition({ lastMoveDay: 20_000, movesToday: 2 });
    expect(movesText(position, now)).toBe('2 of 5 moves used today');
  });

  test('an earlier day with moves: none used today, the old count is named', () => {
    const position = makePosition({ lastMoveDay: 19_999, movesToday: 3 });
    expect(movesText(position, now)).toBe('0 of 5 moves used today (3 earlier)');
  });

  test('an earlier day without moves', () => {
    expect(movesText(makePosition({ lastMoveDay: 0, movesToday: 0 }), now)).toBe(
      '0 of 5 moves used today',
    );
  });
});

describe('amounts', () => {
  test('idle amounts: two decimals, a bare 0 for nothing', () => {
    expect(idleAmountText(0n)).toBe('0');
    expect(idleAmountText(ONE / 2n)).toBe('0.50');
    expect(idleAmountText(1_234n * ONE + ONE / 4n)).toBe('1,234.25');
  });

  test('fee amounts: five decimals, a bare 0 for nothing', () => {
    expect(feeAmountText(0n)).toBe('0');
    expect(feeAmountText(ONE / 4_000n)).toBe('0.00025');
  });
});

describe('worthView (legacy C.3)', () => {
  test('level with the benchmark', () => {
    expect(worthView(makePosition())).toEqual({
      actual: '5.0000',
      bench: '5.0000',
      deltaText: '0.00% (0.0 bps)',
      direction: 'flat',
      gainText: '0',
      hasGain: false,
      feePercent: '10%',
      feeText: '0',
      known: true,
    });
  });

  test('ahead: gain beyond the 4-wei tolerance, fee = gain x perfFeeBps / 10,000', () => {
    const position = makePosition({
      actualValue: 5n * ONE + ONE / 50n,
      benchValue: 5n * ONE,
      perfFeeBps: 1_500,
    });
    const view = worthView(position);
    expect(view.actual).toBe('5.0200');
    expect(view.deltaText).toBe('+0.40% (+40.0 bps)');
    expect(view.direction).toBe('up');
    expect(view.gainText).toBe('+0.02000');
    expect(view.hasGain).toBe(true);
    expect(view.feePercent).toBe('15%');
    expect(view.feeText).toBe('0.00300');
  });

  test('a lead of 4 wei or less is a tie', () => {
    const position = makePosition({ actualValue: 5n * ONE + 4n, benchValue: 5n * ONE });
    expect(worthView(position)).toMatchObject({ gainText: '0', hasGain: false, feeText: '0' });
  });

  test('behind: a real minus, no gain, no fee', () => {
    const position = makePosition({ actualValue: 5n * ONE - ONE / 20n, benchValue: 5n * ONE });
    const view = worthView(position);
    expect(view.deltaText).toBe('−1.00% (−100.0 bps)');
    expect(view.direction).toBe('down');
    expect(view.gainText).toBe('0');
  });

  test('a value that could not be read is a dash, not a zero', () => {
    const view = worthView(makePosition({ actualValue: null, benchValue: null }));
    expect(view).toMatchObject({ actual: '—', bench: '—', known: false, direction: 'flat' });
    expect(view.deltaText).toBe('Could not read the value');
  });
});

describe('guardrailChips', () => {
  test('the five rules in the order drawn, basis points as a percent', () => {
    expect(guardrailChips(makePosition().rails)).toEqual([
      'Width 180 to 900',
      'Shift up to 300',
      '5 moves a day',
      'At least 35% working',
      'Within 250 of average price',
    ]);
  });

  test('grouping, one move, no moves, and the average-price check switched off', () => {
    expect(
      guardrailChips({
        minWidth: 60,
        maxWidth: 12_000,
        maxDrift: 0,
        maxMovesPerDay: 1,
        minDeployedBps: 1_250,
        maxTwapDeviation: 0,
      }),
    ).toEqual([
      'Width 60 to 12,000',
      'Shift up to 0',
      '1 move a day',
      'At least 12.50% working',
      'Average-price check off',
    ]);
    expect(guardrailChips({ ...makePosition().rails, maxMovesPerDay: 0 })[2]).toBe(
      'Moves paused (0 a day)',
    );
  });
});

describe('rangeTrackView', () => {
  test('never moved, nothing proposed: only the range and the price', () => {
    const view = rangeTrackView(makePosition(), 30, true);
    expect(view.benchmark).toBeNull();
    expect(view.proposed).toBeNull();
    expect(view.range).toEqual({ lower: -180, upper: 180 });
    expect(view.priceLabel).toBe('Price +30');
    expect(view.labels.map((l) => l.text)).toEqual(['Your range, −180 to +180']);
    expect(view.describe).toBe(
      'Your range is still at the benchmark, −180 to +180. The current price, tick +30, is inside your range.',
    );
  });

  test('never moved, a move is ready: the proposed range is drawn and named first', () => {
    const position = makePosition({
      preview: { status: 'ready', move: true, allowed: true, newLower: -60, newUpper: 300 },
    });
    const view = rangeTrackView(position, 210, true);
    expect(view.proposed).toEqual({ lower: -60, upper: 300, blocked: false });
    expect(view.labels[0]).toMatchObject({
      text: 'Proposed, −60 to +300',
      at: 300,
      tone: 'cobalt',
      row: 'top',
    });
    expect(view.describe).toBe(
      'Your range is still at the benchmark, −180 to +180. The strategy proposes moving it to −60 to +300. The current price is tick +210.',
    );
  });

  test('a blocked move is drawn as blocked and said so', () => {
    const position = makePosition({
      preview: { status: 'ready', move: true, allowed: false, newLower: -60, newUpper: 300 },
    });
    const view = rangeTrackView(position, null, false);
    expect(view.proposed).toEqual({ lower: -60, upper: 300, blocked: true });
    expect(view.labels[0]).toMatchObject({ text: 'Blocked, −60 to +300', tone: 'warning' });
    expect(view.priceLabel).toBeUndefined();
    expect(view.describe).toBe(
      "The range is still at the benchmark, −180 to +180. The strategy proposes moving it to −60 to +300, but the owner's rules block that move.",
    );
  });

  test('moved: benchmark and range, outer ticks, where the price sits', () => {
    const position = makePosition({ tickLower: 240, tickUpper: 600 });
    const view = rangeTrackView(position, 660, true);
    expect(view.benchmark).toEqual({ lower: -180, upper: 180 });
    expect(view.labels.map((l) => [l.text, l.at, l.row, l.tone])).toEqual([
      ['Benchmark', -180, 'top', 'muted'],
      ['Your range now', 600, 'top', 'ink'],
      ['−180', -180, 'bottom', 'muted'],
      ['+600', 600, 'bottom', 'ink'],
    ]);
    expect(view.describe).toBe(
      'The benchmark range is −180 to +180. The strategy has moved your range to +240 to +600. The current price, tick +660, is above your range.',
    );
    expect(rangeTrackView(position, 120, true).describe).toContain('is below your range.');
    expect(rangeTrackView(position, 240, true).describe).toContain('is inside your range.');
  });
});

describe('compactSummary', () => {
  test('range, worth against the benchmark, and what the preview says', () => {
    expect(compactSummary(makePosition(), 'LETH', false)).toBe(
      'Range −180 to +180 · worth 5.0000 vs 5.0000 LETH · no move needed',
    );
  });

  test('an unreadable value is said, not shown as zero', () => {
    const position = makePosition({ actualValue: null, benchValue: null });
    expect(compactSummary(position, 'LETH', false)).toBe(
      'Range −180 to +180 · worth not readable right now · no move needed',
    );
  });
});

describe('dialog helpers', () => {
  test('the switch dialog preselects the first strategy that is not the current one', () => {
    expect(defaultMigrateTarget('hold')).toBe('trailing');
    expect(defaultMigrateTarget('trailing')).toBe('hold');
    expect(defaultMigrateTarget('volatility')).toBe('hold');
  });

  test('the sentence about the range the new limits must fit', () => {
    expect(currentRangeSentence(makePosition({ tickLower: 240, tickUpper: 600 }))).toBe(
      'Your range is +240 to +600 right now, 360 ticks wide.',
    );
  });

  test('the first invalid field, in the order drawn', () => {
    expect(firstInvalidRail({ maxDrift: 'x', maxWidth: 'y' })).toBe('maxWidth');
    expect(firstInvalidRail({ range: 'only the range' })).toBeNull();
    expect(firstInvalidRail({})).toBeNull();
  });

  test('basis points are typed as a percent', () => {
    expect(bpsToPercentInput(3_500)).toBe(35);
    expect(bpsToPercentInput(1_250)).toBe(12.5);
    expect(percentInputToBps('35')).toBe(3_500);
    expect(percentInputToBps('12.5')).toBe(1_250);
    expect(percentInputToBps('0.07')).toBe(7);
    expect(percentInputToBps('')).toBe(0);
    expect(percentInputToBps('101')).toBe(10_100);
  });

  test('withdraw estimate: worth minus the estimated fee', () => {
    const position = makePosition({
      tickLower: 240,
      tickUpper: 600,
      actualValue: 5n * ONE + ONE / 50n,
      benchValue: 5n * ONE,
      perfFeeBps: 1_500,
    });
    expect(withdrawEstimate(position)).toEqual({
      rangeText: '+240 to +600',
      worthText: '5.0200',
      feePercent: '15%',
      feeText: '0.00300',
      backText: '5.0170',
    });
    expect(withdrawEstimate(makePosition({ actualValue: null }))).toMatchObject({
      worthText: '—',
      backText: '—',
    });
  });
});
