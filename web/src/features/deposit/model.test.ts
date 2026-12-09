import { maxUint256, parseUnits } from 'viem';
import { beforeEach, describe, expect, test } from 'vitest';
import type { TokenBalances } from '../../data';
import { DEFAULT_GUARDRAILS, GUARDRAIL_PRESETS } from '../../lib/guardrails';
import { handOffToDeposit, resetLeashStore } from '../../state';
import {
  applyPreset,
  getDepositDraft,
  INITIAL_DRAFT,
  markSubmitted,
  resetDepositDraft,
  resolveDraft,
  setAmount,
  setAutoRebalance,
  setBothAmounts,
  setRail,
  setStrategy,
  setTick,
} from './draft';
import {
  approvalHint,
  bpsToPercentText,
  DEFAULT_DEPOSIT_FORM,
  describeRange,
  feeCopy,
  firstValidationIssue,
  guardrailLines,
  PRESET_COPY,
  parseDepositAmounts,
  percentTextToBps,
  reviewRange,
  selectedQuickAmount,
  shortTokens,
  successCopy,
  tickPriceHelper,
  walletAsks,
  widthSentence,
} from './model';

const ZERO = 0n;
const wei = (text: string) => parseUnits(text, 18);
const balances = (overrides: Partial<TokenBalances> = {}): TokenBalances => ({
  bal0: wei('1000'),
  bal1: wei('1000'),
  allow0: ZERO,
  allow1: ZERO,
  ...overrides,
});

describe('parseDepositAmounts (the old parsedAmounts)', () => {
  test('18 decimals, trimmed', () => {
    expect(parseDepositAmounts(' 10 ', '2.5')).toEqual({
      amount0: wei('10'),
      amount1: wei('2.5'),
      error: null,
    });
  });

  test('blank means zero, and one side may be zero', () => {
    expect(parseDepositAmounts('', '3')).toEqual({ amount0: ZERO, amount1: wei('3'), error: null });
    expect(parseDepositAmounts('3', '   ')).toEqual({
      amount0: wei('3'),
      amount1: ZERO,
      error: null,
    });
  });

  test('".5" and "1." are accepted', () => {
    expect(parseDepositAmounts('.5', '1.')).toEqual({
      amount0: wei('0.5'),
      amount1: wei('1'),
      error: null,
    });
  });

  test('both zero, or a negative amount: the "positive" message', () => {
    const message = 'Enter a positive deposit amount for at least one token.';
    expect(parseDepositAmounts('', '')).toEqual({ error: message });
    expect(parseDepositAmounts('0', '0.0')).toEqual({ error: message });
    expect(parseDepositAmounts('-1', '5')).toEqual({ error: message });
    // More than 18 decimals round to zero.
    expect(parseDepositAmounts('0.0000000000000000001', '')).toEqual({ error: message });
  });

  test('anything parseUnits refuses: the format message', () => {
    for (const bad of ['abc', '1,000', '1e3', '1 000']) {
      expect(parseDepositAmounts(bad, '1')).toEqual({ error: 'Invalid token amount format.' });
      expect(parseDepositAmounts('1', bad)).toEqual({ error: 'Invalid token amount format.' });
    }
  });
});

describe('approvalHint (the old needsApprove0 / needsApprove1)', () => {
  const parsed = parseDepositAmounts('10', '10');

  test('needed when the allowance read is below the amount', () => {
    expect(
      approvalHint(false, parsed, balances({ allow0: wei('9.99'), allow1: wei('10') })),
    ).toEqual({ token0: 'needed', token1: 'approved', needsApprove0: true, needsApprove1: false });
  });

  test('unknown without an allowance read (no wallet, still loading)', () => {
    for (const data of [undefined, null]) {
      const hint = approvalHint(false, parsed, data);
      expect(hint).toEqual({
        token0: 'unknown',
        token1: 'unknown',
        needsApprove0: false,
        needsApprove1: false,
      });
    }
  });

  test('ETH as token 0 never needs one', () => {
    const hint = approvalHint(true, parsed, balances({ allow0: maxUint256 }));
    expect(hint.token0).toBe('native');
    expect(hint.needsApprove0).toBe(false);
    expect(hint.needsApprove1).toBe(true);
  });

  test('a zero amount needs none; amounts that do not parse are unknown', () => {
    expect(approvalHint(false, parseDepositAmounts('', '5'), balances()).token0).toBe('none');
    const broken = approvalHint(false, parseDepositAmounts('abc', '5'), balances());
    expect(broken).toMatchObject({ token0: 'unknown', token1: 'unknown', needsApprove0: false });
  });
});

describe('walletAsks', () => {
  const parsed = parseDepositAmounts('10', '10');

  test('one approval needed, one already there: only what is left is numbered', () => {
    const hint = approvalHint(false, parsed, balances({ allow1: maxUint256 }));
    expect(walletAsks(hint, 'AAA', 'BBB')).toEqual([
      { key: 'approve0', state: 'todo', n: 1, text: 'Approve AAA for LeashHook' },
      { key: 'approve1', state: 'done', text: 'BBB is already approved' },
      { key: 'deposit', state: 'todo', n: 2, text: 'Confirm the deposit' },
    ]);
  });

  test('both needed', () => {
    const rows = walletAsks(approvalHint(false, parsed, balances()), 'AAA', 'BBB');
    expect(rows.map((row) => [row.n, row.text])).toEqual([
      [1, 'Approve AAA for LeashHook'],
      [2, 'Approve BBB for LeashHook'],
      [3, 'Confirm the deposit'],
    ]);
  });

  test('nothing read yet: approvals run only if needed', () => {
    const rows = walletAsks(approvalHint(false, parsed, undefined), 'AAA', 'BBB');
    expect(rows.map((row) => row.text)).toEqual([
      'Approve AAA for LeashHook, if needed',
      'Approve BBB for LeashHook, if needed',
      'Confirm the deposit',
    ]);
  });

  test('ETH and zero amounts have no row', () => {
    const hint = approvalHint(true, parseDepositAmounts('1', ''), balances());
    expect(walletAsks(hint, 'ETH', 'BBB')).toEqual([
      { key: 'deposit', state: 'todo', n: 1, text: 'Confirm the deposit' },
    ]);
  });
});

describe('balances and quick amounts', () => {
  test('shortTokens names the tokens the wallet holds less of', () => {
    const parsed = parseDepositAmounts('10', '10');
    expect(
      shortTokens(parsed, balances({ bal0: wei('9'), bal1: wei('10') }), 'AAA', 'BBB'),
    ).toEqual(['AAA']);
    expect(shortTokens(parsed, balances({ bal0: ZERO, bal1: ZERO }), 'AAA', 'BBB')).toEqual([
      'AAA',
      'BBB',
    ]);
    expect(shortTokens(parsed, balances(), 'AAA', 'BBB')).toEqual([]);
    expect(shortTokens(parsed, undefined, 'AAA', 'BBB')).toEqual([]);
    expect(shortTokens(parseDepositAmounts('x', '1'), balances(), 'AAA', 'BBB')).toEqual([]);
  });

  test('a quick amount is selected only when both fields equal it', () => {
    expect(selectedQuickAmount(parseDepositAmounts('10', '10'))).toBe(10);
    expect(selectedQuickAmount(parseDepositAmounts('50.0', ' 50'))).toBe(50);
    expect(selectedQuickAmount(parseDepositAmounts('100', '100'))).toBe(100);
    expect(selectedQuickAmount(parseDepositAmounts('10', '50'))).toBeNull();
    expect(selectedQuickAmount(parseDepositAmounts('20', '20'))).toBeNull();
    expect(selectedQuickAmount(parseDepositAmounts('abc', '10'))).toBeNull();
  });
});

describe('percent field', () => {
  test('basis points to the percentage shown and back', () => {
    expect(bpsToPercentText(5000)).toBe('50');
    expect(bpsToPercentText(5250)).toBe('52.5');
    expect(bpsToPercentText(0)).toBe('0');
    expect(percentTextToBps('50')).toBe(5000);
    expect(percentTextToBps('52.5')).toBe(5250);
    expect(percentTextToBps('0.07')).toBe(7);
    expect(percentTextToBps('')).toBe(0);
    expect(percentTextToBps('150')).toBe(15000);
  });
});

describe('sentences', () => {
  test('describeRange says where the price is', () => {
    expect(describeRange(-120, 120, 60)).toBe(
      'Your range covers ticks −120 to +120. The current price, tick +60, is inside it.',
    );
    expect(describeRange(-120, 120, -180)).toBe(
      'Your range covers ticks −120 to +120. The current price, tick −180, is below it.',
    );
    expect(describeRange(-120, 120, 120)).toBe(
      'Your range covers ticks −120 to +120. The current price, tick +120, is above it.',
    );
    expect(describeRange(-120, 120, null)).toBe('Your range covers ticks −120 to +120.');
  });

  test('widthSentence', () => {
    expect(widthSentence(-120, 120, 60)).toBe('Width 240 ticks, in steps of 60.');
    expect(widthSentence(-600, 600, 60)).toBe('Width 1,200 ticks, in steps of 60.');
    expect(widthSentence(120, -120, 60)).toBe('Ticks move in steps of 60.');
  });

  test('tickPriceHelper names token 1 per token 0', () => {
    expect(tickPriceHelper(0, 'AAA', 'BBB')).toBe('Price 1.0000 BBB per AAA');
  });

  test('reviewRange', () => {
    expect(reviewRange(-60, 60)).toEqual({ ticks: '−60 to +60', prices: '0.9940 to 1.0060' });
  });

  test('guardrailLines', () => {
    expect(guardrailLines(DEFAULT_GUARDRAILS)).toEqual([
      '120 to 600 wide · shift up to 600',
      '4 moves a day · 50% working',
      'Within 400 of average',
    ]);
    expect(
      guardrailLines({
        minWidth: 180,
        maxWidth: 1200,
        maxDrift: 900,
        maxMovesPerDay: 1,
        minDeployedBps: 5250,
        maxTwapDeviation: 0,
      }),
    ).toEqual([
      '180 to 1,200 wide · shift up to 900',
      '1 move a day · 52.50% working',
      'Average price check off',
    ]);
    expect(guardrailLines({ ...DEFAULT_GUARDRAILS, maxMovesPerDay: 0 })[1]).toBe(
      'Moves paused · 50% working',
    );
  });

  test('feeCopy', () => {
    expect(feeCopy(1250)).toEqual({
      value: '12.50% of gains above your benchmark',
      sub: 'Nothing if it does not beat it',
    });
    expect(feeCopy(0)).toEqual({ value: 'None', sub: 'This strategy takes no fee' });
    expect(feeCopy(undefined).value).toBe('Only on gains above your benchmark');
  });

  test('successCopy', () => {
    expect(successCopy('TrailingRange', true)).toEqual({
      title: 'Position opened with TrailingRange.',
      detail: 'Automatic moves are on.',
      message: 'Position opened with TrailingRange. Automatic moves are on.',
    });
    expect(successCopy('Hold', false).detail).toBe('Automatic moves are off.');
  });

  test('firstValidationIssue keeps the old priority: range, then the rules in order', () => {
    expect(firstValidationIssue({})).toBeNull();
    expect(firstValidationIssue({ maxDrift: 'b', range: 'a', minWidth: 'c' })).toEqual({
      key: 'range',
      message: 'a',
    });
    expect(firstValidationIssue({ maxTwapDeviation: 'z', maxWidth: 'y' })).toEqual({
      key: 'maxWidth',
      message: 'y',
    });
  });

  test('every preset has its plain wording', () => {
    for (const preset of GUARDRAIL_PRESETS) {
      expect(PRESET_COPY[preset.id]?.label).toBeTruthy();
    }
  });
});

describe('the draft', () => {
  beforeEach(() => {
    resetLeashStore();
    resetDepositDraft();
  });

  test('starts from the old defaults', () => {
    expect(getDepositDraft()).toEqual(INITIAL_DRAFT);
    expect(INITIAL_DRAFT.form).toEqual({
      strategyKey: 'trailing',
      tickLower: -120,
      tickUpper: 120,
      rails: DEFAULT_GUARDRAILS,
      autoRebalance: true,
      amount0: '10',
      amount1: '10',
    });
    expect(DEFAULT_DEPOSIT_FORM).toBe(INITIAL_DRAFT.form);
  });

  test('a hand-off sets rules and range only, and says so', () => {
    setStrategy('volatility');
    setAmount(0, '25');
    setAmount(1, '');
    setAutoRebalance(false);
    const rails = { ...DEFAULT_GUARDRAILS, maxWidth: 480, minDeployedBps: 5250 };
    handOffToDeposit({ rails, tickLower: -240, tickUpper: 180 });

    const draft = getDepositDraft();
    expect(draft.fromCompare).toBe(true);
    expect(draft.form).toEqual({
      strategyKey: 'volatility',
      tickLower: -240,
      tickUpper: 180,
      rails,
      autoRebalance: false,
      amount0: '25',
      amount1: '',
    });
  });

  test('editing the range or a rule ends "copied"; strategy, amounts and the switch do not', () => {
    handOffToDeposit({ rails: DEFAULT_GUARDRAILS, tickLower: -60, tickUpper: 60 });
    setStrategy('hold');
    setBothAmounts('50');
    setAutoRebalance(false);
    expect(getDepositDraft().fromCompare).toBe(true);
    expect(getDepositDraft().form.tickLower).toBe(-60);

    setTick('upper', 120);
    expect(getDepositDraft().fromCompare).toBe(false);
    expect(getDepositDraft().form).toMatchObject({ tickLower: -60, tickUpper: 120 });

    handOffToDeposit({ rails: DEFAULT_GUARDRAILS, tickLower: -60, tickUpper: 60 });
    expect(getDepositDraft().fromCompare).toBe(true);
    setRail('maxDrift', 300);
    expect(getDepositDraft().fromCompare).toBe(false);
    expect(getDepositDraft().form.rails.maxDrift).toBe(300);
  });

  test('handing over the same values again re-applies them after an edit', () => {
    const source = { rails: DEFAULT_GUARDRAILS, tickLower: -60, tickUpper: 60 };
    handOffToDeposit(source);
    setTick('lower', -180);
    expect(getDepositDraft().form.tickLower).toBe(-180);
    handOffToDeposit(source);
    expect(getDepositDraft().form.tickLower).toBe(-60);
    expect(getDepositDraft().fromCompare).toBe(true);
  });

  test('resolveDraft leaves a draft alone once the hand-off was taken', () => {
    const preset = { rails: DEFAULT_GUARDRAILS, tickLower: -60, tickUpper: 60, version: 3 };
    const taken = resolveDraft(INITIAL_DRAFT, preset);
    expect(taken.presetVersion).toBe(3);
    expect(resolveDraft(taken, preset)).toBe(taken);
    expect(resolveDraft(INITIAL_DRAFT, null)).toBe(INITIAL_DRAFT);
  });

  test('a preset sets its rules and its range', () => {
    const preset = GUARDRAIL_PRESETS[1];
    if (!preset) throw new Error('no preset');
    applyPreset(preset);
    expect(getDepositDraft().form).toMatchObject({
      rails: preset.rails,
      tickLower: preset.tickLower,
      tickUpper: preset.tickUpper,
      strategyKey: 'trailing',
      amount0: '10',
    });
  });

  test('markSubmitted remembers what the deposit was sent with', () => {
    setStrategy('hold');
    setAutoRebalance(false);
    markSubmitted();
    setStrategy('trailing');
    expect(getDepositDraft().submitted).toEqual({ strategyKey: 'hold', autoRebalance: false });
  });
});
