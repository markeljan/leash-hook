import { describe, expect, test } from 'vitest';
import { type CompareRow, type ScoredCompareRow, scoreCompareRows } from '../../data';
import { DEPLOYMENTS } from '../../generated/deployments';
import {
  DEFAULT_GUARDRAILS,
  GUARDRAIL_PRESETS,
  type GuardrailPreset,
  validateGuardrailsAndRange,
} from '../../lib/guardrails';
import { buildStrategyLookup } from '../../lib/strategies';
import { DEFAULT_SANDBOX } from '../../state';
import {
  bracketRange,
  deltaLine,
  differenceText,
  directionOf,
  historyHelper,
  historyText,
  matchingPresetId,
  meterWidth,
  movesText,
  numberWord,
  presetCopy,
  railSliders,
  rangeWidthText,
  replayProblemOf,
  resultHeadline,
  stepsText,
  strategyCopy,
  tickFromInput,
  trackRecordText,
  twapDeviationText,
  validationLines,
  valueText,
} from './compareView';

const MANIFEST = DEPLOYMENTS[1301];
const { hold, trailing, volatility } = MANIFEST.strategies;
const LOOKUP = buildStrategyLookup(MANIFEST.strategies);
const AUTHOR = '0x00000000000000000000000000000000000000A1';
const E16 = 10n ** 16n;
const BENCH = 2000n * E16;

function row(
  strategy: `0x${string}`,
  valueE16: bigint,
  extra: Partial<CompareRow> = {},
): CompareRow {
  return {
    strategy,
    author: AUTHOR,
    perfFeeBps: 1000,
    liveWins: 0,
    liveTies: 0,
    liveLosses: 0,
    replay: {
      strategyValue: valueE16 * E16,
      benchmarkValue: BENCH,
      steps: 7,
      moves: 0,
      rejected: 0,
      finalLower: -120,
      finalUpper: 120,
    },
    ...extra,
  };
}

/** The old panel's vector: 20 / 20.10 / 19.96 against 20, in contract order. */
const DEMO_PRESET = GUARDRAIL_PRESETS.find(
  (preset) => preset.id === 'demo-default',
) as GuardrailPreset;
const SCORED = scoreCompareRows([row(hold, 2000n), row(trailing, 2010n), row(volatility, 1996n)]);

describe('presets', () => {
  test('each preset card says what pressing it applies, in the redesign wording', () => {
    const copy = Object.fromEntries(GUARDRAIL_PRESETS.map((p) => [p.id, presetCopy(p)]));
    expect(copy['demo-default']).toEqual({
      title: 'Demo balanced',
      description: 'Matches the demo pool: ±120 start, 4 moves a day.',
    });
    expect(copy['tight-scalp']).toEqual({
      title: 'Tight concentration',
      description: 'Narrow 120 to 300 band, more moves allowed.',
    });
    expect(copy['wide-vol']).toEqual({
      title: 'Volatility adaptive',
      description: 'Wide 180 to 1,200 allowance so the range can resize.',
    });
    expect(copy['strict-vault']).toEqual({
      title: 'Strict guardrails',
      description: 'Stays close to the average price, few moves.',
    });
  });

  test('an unknown preset falls back to its own label and summary', () => {
    const custom = { ...DEMO_PRESET, id: 'house', label: 'House', summary: 'Ours' };
    expect(presetCopy(custom)).toEqual({ title: 'House', description: 'Ours' });
  });

  test('the selected preset is the one the sandbox equals exactly; none once edited', () => {
    expect(matchingPresetId(DEFAULT_SANDBOX)).toBe('demo-default');
    for (const preset of GUARDRAIL_PRESETS) {
      expect(matchingPresetId({ ...preset })).toBe(preset.id);
    }
    expect(matchingPresetId({ ...DEFAULT_SANDBOX, tickLower: -180 })).toBeNull();
    expect(
      matchingPresetId({
        ...DEFAULT_SANDBOX,
        rails: { ...DEFAULT_GUARDRAILS, maxMovesPerDay: 5 },
      }),
    ).toBeNull();
  });
});

describe('starting range', () => {
  test('a tick input is read as the old panel read it: Number(), a cleared field is 0', () => {
    expect(tickFromInput('-180')).toBe(-180);
    expect(tickFromInput('120')).toBe(120);
    expect(tickFromInput('')).toBe(0);
    expect(tickFromInput('abc')).toBe(0);
    expect(tickFromInput('90.5')).toBe(90.5);
  });

  test('the width readout', () => {
    expect(rangeWidthText(-120, 120)).toBe('Width 240 ticks');
    expect(rangeWidthText(-600, 600)).toBe('Width 1,200 ticks');
    expect(rangeWidthText(120, 60)).toBe('Width −60 ticks');
  });
});

describe('sliders', () => {
  test('bounds and steps are the old sandbox controls, with the spacing where it applied', () => {
    const bounds = (spacing: number) =>
      railSliders(spacing).map((s) => [s.key, s.min, s.max, s.step]);
    expect(bounds(60)).toEqual([
      ['minWidth', 60, 1200, 60],
      ['maxWidth', 60, 2400, 60],
      ['maxDrift', 0, 1800, 60],
      ['maxMovesPerDay', 0, 24, 1],
      ['minDeployedBps', 0, 9500, 250],
      ['maxTwapDeviation', 0, 1200, 20],
    ]);
    expect(bounds(10).slice(0, 3)).toEqual([
      ['minWidth', 10, 1200, 10],
      ['maxWidth', 10, 2400, 10],
      ['maxDrift', 0, 1800, 10],
    ]);
  });

  test('labels, readouts and helpers', () => {
    const byKey = Object.fromEntries(railSliders(60).map((s) => [s.key, s]));
    expect(byKey.minWidth?.label).toBe('Narrowest range');
    expect(byKey.minWidth?.format(120)).toBe('120 ticks');
    expect(byKey.minWidth?.helper).toBe('how tight the strategy may squeeze');
    expect(byKey.maxWidth?.label).toBe('Widest range');
    expect(byKey.maxWidth?.format(1200)).toBe('1,200 ticks');
    expect(byKey.maxWidth?.helper).toBe('how far it may spread out');
    expect(byKey.maxDrift?.label).toBe('Biggest shift per move');
    expect(byKey.maxDrift?.helper).toBe('how far the center may travel at once');
    expect(byKey.maxMovesPerDay?.label).toBe('Moves per day');
    expect(byKey.maxMovesPerDay?.format(4)).toBe('4 per UTC day');
    expect(byKey.maxMovesPerDay?.helper).toBe('set to 0 to pause all moves');
    expect(byKey.minDeployedBps?.label).toBe('Keep at least this much working');
    expect(byKey.minDeployedBps?.format(5000)).toBe('50%');
    expect(byKey.minDeployedBps?.format(1250)).toBe('12.50%');
    expect(byKey.minDeployedBps?.showRaw).toBe(true);
    expect(byKey.minDeployedBps?.helper).toBe('share that must stay in the pool after a move');
    expect(byKey.maxTwapDeviation?.label).toBe('Stay near the average price');
    expect(byKey.maxTwapDeviation?.tone).toBe('cobalt');
    expect(byKey.maxTwapDeviation?.helper).toBe(
      'blocks moves during sudden spikes, 0 turns it off',
    );
    expect(
      railSliders(60)
        .filter((s) => s.showRaw)
        .map((s) => s.key),
    ).toEqual(['minDeployedBps']);
  });

  test('the average-price rule reads "Off" at 0', () => {
    expect(twapDeviationText(0)).toBe('Off');
    expect(twapDeviationText(400)).toBe('±400 ticks');
    expect(twapDeviationText(1200)).toBe('±1,200 ticks');
  });

  test('the history helper names the cap and the number of strategies', () => {
    expect(historyHelper(171, 3)).toBe('Up to 171 when comparing three strategies.');
    expect(historyHelper(257, 2)).toBe('Up to 257 when comparing two strategies.');
    expect(historyHelper(512, 1)).toBe('Up to 512 when comparing one strategy.');
    expect(historyHelper(512, 0)).toBe('Up to 512 prices.');
    expect(numberWord(8)).toBe('eight');
    expect(numberWord(12)).toBe('12');
    expect(historyText(64)).toBe('64 prices');
    expect(historyText(1)).toBe('1 price');
  });

  test('validation lines keep the exact messages, range first, each rule with its term', () => {
    const errors = validateGuardrailsAndRange(
      { ...DEFAULT_GUARDRAILS, minWidth: 30, maxMovesPerDay: 70_000 },
      60,
      120,
      120,
    );
    expect(validationLines(errors)).toEqual([
      { key: 'range', term: null, message: 'Lower tick must be strictly less than upper tick.' },
      { key: 'minWidth', term: 'minWidth', message: 'Must be an integer in [60, 1,774,440].' },
      { key: 'maxMovesPerDay', term: 'maxMovesPerDay', message: 'Must be between 0 and 65,535.' },
    ]);
    expect(validationLines({})).toEqual([]);
  });
});

describe('strategy copy', () => {
  test('the three strategies of the network', () => {
    expect(strategyCopy(hold, LOOKUP)).toMatchObject({
      known: true,
      key: 'hold',
      title: 'Hold',
      badge: 'The control group',
      badgeTone: 'neutral',
      description:
        'Leaves your range exactly where you put it. Every other strategy is measured against this.',
    });
    expect(strategyCopy(trailing, LOOKUP)).toMatchObject({
      key: 'trailing',
      title: 'TrailingRange',
      badge: 'Follows the price',
      badgeTone: 'info',
      description:
        'When price leaves your range, it slides the same-width range up against the price, on the side your tokens can fund without a swap.',
    });
    expect(strategyCopy(volatility, LOOKUP)).toMatchObject({
      key: 'volatility',
      title: 'VolatilityWidth',
      badge: 'Adapts to volatility',
      badgeTone: 'info',
      description:
        'Reads recent prices to tighten the range in calm markets for denser fees, and widens it when things get choppy.',
    });
  });

  test('an address is matched whatever its letter case', () => {
    expect(strategyCopy(trailing.toLowerCase() as `0x${string}`, LOOKUP).title).toBe(
      'TrailingRange',
    );
  });

  test('an unknown contract keeps the old "Custom (0x…)" fallback and never borrows Hold', () => {
    const copy = strategyCopy(AUTHOR, LOOKUP);
    expect(copy.known).toBe(false);
    expect(copy.title).toBe(`Custom (${AUTHOR.slice(0, 6)}…${AUTHOR.slice(-4)})`);
    expect(copy.badge).toBe('Custom');
    expect(copy.description).toBe('External registered IStrategy contract');
  });
});

describe('results', () => {
  test('the headline names the leader and its gain without the sign', () => {
    expect(resultHeadline(SCORED, LOOKUP)).toEqual({
      headline: 'TrailingRange beat doing nothing by 0.50%',
      sub: 'Across 7 price steps of real pool history, before its fee.',
      leader: trailing,
    });
  });

  test('a lead that rounds to 0.00% is said in words, never "beat doing nothing by 0.00%"', () => {
    const narrow = scoreCompareRows([
      row(hold, 2000n),
      row(trailing, 2000n, {
        replay: { ...row(trailing, 2000n).replay, strategyValue: 20_000_100_000_000_000_000n },
      }),
    ]);
    const result = resultHeadline(narrow, LOOKUP);
    expect(result.leader).toBe(trailing);
    expect(result.headline).toBe('TrailingRange beat doing nothing by less than 0.01%');
  });

  test('nobody is named when the best strategy is not ahead of doing nothing', () => {
    const flat = scoreCompareRows([row(hold, 2000n), row(trailing, 2000n)]);
    expect(resultHeadline(flat, LOOKUP)).toEqual({
      headline: 'No strategy beat doing nothing',
      sub: 'Across 7 price steps of real pool history, before fees.',
      leader: null,
    });
    const behind = scoreCompareRows([row(hold, 1990n), row(volatility, 1996n)]);
    expect(resultHeadline(behind, LOOKUP).leader).toBeNull();
    expect(resultHeadline([], LOOKUP).leader).toBeNull();
  });

  test('one step is singular', () => {
    expect(stepsText(1)).toBe('1 price step');
    expect(stepsText(12)).toBe('12 price steps');
    expect(stepsText(1500)).toBe('1,500 price steps');
  });

  test('value, difference line and table cell', () => {
    const [flat, ahead, behind] = SCORED as [ScoredCompareRow, ScoredCompareRow, ScoredCompareRow];
    expect(valueText(2010n * E16)).toBe('20.1000');
    expect(valueText(BENCH)).toBe('20.0000');
    expect(deltaLine(flat.delta)).toBe('0.00%, same as doing nothing');
    expect(deltaLine(ahead.delta)).toBe('+0.50% vs doing nothing');
    expect(deltaLine(behind.delta)).toBe('−0.20% vs doing nothing');
    expect(differenceText(flat.delta)).toBe('0.00% (0.0 bps)');
    expect(differenceText(ahead.delta)).toBe('+0.50% (+50.0 bps)');
    expect(differenceText(behind.delta)).toBe('−0.20% (−20.0 bps)');
    expect(SCORED.map((r) => directionOf(r.delta.sign))).toEqual(['flat', 'up', 'down']);
  });

  test('the meter keeps the old bar widths: 6 when flat, relative to the largest gap', () => {
    expect(SCORED.map((r) => meterWidth(r.barWidthPct))).toEqual(['6.0%', '100.0%', '40.0%']);
  });

  test('moves made', () => {
    expect(movesText(3, 1)).toBe('3, plus 1 blocked by your rules');
    expect(movesText(2, 0)).toBe('2, none blocked');
    expect(movesText(0, 0, true)).toBe('None, by design');
    expect(movesText(0, 0)).toBe('None');
    expect(movesText(0, 4)).toBe('None, 4 blocked by your rules');
  });

  test('live track record', () => {
    expect(trackRecordText(0, 0, 0)).toBe('Nothing settled yet');
    expect(trackRecordText(1, 0, 0)).toBe('1 win · 0 ties · 0 losses');
    expect(trackRecordText(0, 1, 0)).toBe('0 wins · 1 tie · 0 losses');
    expect(trackRecordText(2, 3, 1)).toBe('2 wins · 3 ties · 1 loss');
  });

  test('the final range in brackets, with real minus signs', () => {
    expect(bracketRange(60, 300)).toBe('[+60, +300]');
    expect(bracketRange(-120, 0)).toBe('[−120, 0]');
  });
});

describe('why a replay failed', () => {
  test('too little history, a silent node, anything else', () => {
    expect(replayProblemOf(new Error('execution reverted: NotEnoughHistory()'))).toBe('history');
    expect(
      replayProblemOf({ kind: 'network', title: 'x', detail: null, code: null, raw: 'x' }),
    ).toBe('unreachable');
    expect(replayProblemOf(new Error('execution reverted: ComparisonTooLarge()'))).toBe('other');
    expect(replayProblemOf(new Error('boom'))).toBe('other');
  });
});
