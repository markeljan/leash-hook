import type { Address } from 'viem';
import type { ScoredCompareRow } from '../../data';
import { displayTick, displayTokenAmount, typographicMinus } from '../../lib/display';
import { describeError } from '../../lib/errors';
import { formatBpsPercent } from '../../lib/format';
import {
  GUARDRAIL_PRESETS,
  type GuardrailPreset,
  type GuardrailsConfig,
  type ValidationErrors,
} from '../../lib/guardrails';
import {
  getStrategyMetaByAddress,
  STRATEGY_DESCRIPTIONS,
  STRATEGY_TAGS,
  type StrategyKey,
  type StrategyMeta,
} from '../../lib/strategies';
import type { SandboxState } from '../../state';

/**
 * Everything the Compare screen decides, as pure functions: the words on the preset cards,
 * the slider table, the result headline and the lines of a strategy card. No React here.
 */

const RAIL_KEYS = [
  'minWidth',
  'maxWidth',
  'maxDrift',
  'maxMovesPerDay',
  'minDeployedBps',
  'maxTwapDeviation',
] as const satisfies readonly (keyof GuardrailsConfig)[];

export type RailKey = (typeof RAIL_KEYS)[number];

function grouped(value: number): string {
  return value.toLocaleString('en-US');
}

/* ------------------------------------------------------------------ presets */

export interface PresetCopy {
  title: string;
  description: string;
}

/**
 * The redesign's wording for a preset. The figures in each sentence are read from the preset
 * itself, so the card can never disagree with what pressing it applies.
 */
export function presetCopy(preset: GuardrailPreset): PresetCopy {
  const { rails } = preset;
  switch (preset.id) {
    case 'demo-default':
      return {
        title: 'Demo balanced',
        description: `Matches the demo pool: ±${grouped(Math.abs(preset.tickUpper))} start, ${rails.maxMovesPerDay} moves a day.`,
      };
    case 'tight-scalp':
      return {
        title: 'Tight concentration',
        description: `Narrow ${grouped(rails.minWidth)} to ${grouped(rails.maxWidth)} band, more moves allowed.`,
      };
    case 'wide-vol':
      return {
        title: 'Volatility adaptive',
        description: `Wide ${grouped(rails.minWidth)} to ${grouped(rails.maxWidth)} allowance so the range can resize.`,
      };
    case 'strict-vault':
      return {
        title: 'Strict guardrails',
        description: 'Stays close to the average price, few moves.',
      };
    default:
      return { title: preset.label, description: preset.summary };
  }
}

function sameRails(a: GuardrailsConfig, b: GuardrailsConfig): boolean {
  return RAIL_KEYS.every((key) => a[key] === b[key]);
}

/** The preset whose rules and range are exactly what the sandbox holds; null once edited. */
export function matchingPresetId(
  sandbox: Pick<SandboxState, 'rails' | 'tickLower' | 'tickUpper'>,
  presets: readonly GuardrailPreset[] = GUARDRAIL_PRESETS,
): string | null {
  const match = presets.find(
    (preset) =>
      preset.tickLower === sandbox.tickLower &&
      preset.tickUpper === sandbox.tickUpper &&
      sameRails(preset.rails, sandbox.rails),
  );
  return match ? match.id : null;
}

/* ------------------------------------------------------------ starting range */

/**
 * What a tick input's text means. The old panel used `Number(value)`: a cleared field is 0,
 * and whatever that implies for the range is then reported by the validation.
 */
export function tickFromInput(text: string): number {
  const value = Number(text);
  return Number.isFinite(value) ? value : 0;
}

/** "Width 240 ticks": upper minus lower, also when the two are the wrong way round. */
export function rangeWidthText(tickLower: number, tickUpper: number): string {
  return `Width ${typographicMinus(grouped(tickUpper - tickLower))} ticks`;
}

/* ------------------------------------------------------------------ sliders */

export interface RailSlider {
  key: RailKey;
  label: string;
  min: number;
  max: number;
  step: number;
  /** The readout at the right of the label, in plain units. */
  format: (value: number) => string;
  /** What the rule does, after the contract term. */
  helper: string;
  /** The raw contract value is shown after the term (basis points are drawn as a percentage). */
  showRaw: boolean;
  tone: 'ink' | 'cobalt';
}

const ticksText = (value: number) => `${grouped(value)} ticks`;

/** "±400 ticks", and "Off" at 0: the contract skips the average-price check then. */
export function twapDeviationText(value: number): string {
  return value === 0 ? 'Off' : `±${grouped(value)} ticks`;
}

/**
 * The six rule sliders with the old sandbox's bounds: both width limits and the shift per move
 * step by the pool's tick spacing, which is also the smallest width.
 */
export function railSliders(spacing: number): readonly RailSlider[] {
  return [
    {
      key: 'minWidth',
      label: 'Narrowest range',
      min: spacing,
      max: 1200,
      step: spacing,
      format: ticksText,
      helper: 'how tight the strategy may squeeze',
      showRaw: false,
      tone: 'ink',
    },
    {
      key: 'maxWidth',
      label: 'Widest range',
      min: spacing,
      max: 2400,
      step: spacing,
      format: ticksText,
      helper: 'how far it may spread out',
      showRaw: false,
      tone: 'ink',
    },
    {
      key: 'maxDrift',
      label: 'Biggest shift per move',
      min: 0,
      max: 1800,
      step: spacing,
      format: ticksText,
      helper: 'how far the center may travel at once',
      showRaw: false,
      tone: 'ink',
    },
    {
      key: 'maxMovesPerDay',
      label: 'Moves per day',
      min: 0,
      max: 24,
      step: 1,
      format: (value) => `${value} per UTC day`,
      helper: 'set to 0 to pause all moves',
      showRaw: false,
      tone: 'ink',
    },
    {
      key: 'minDeployedBps',
      label: 'Keep at least this much working',
      min: 0,
      max: 9500,
      step: 250,
      format: formatBpsPercent,
      helper: 'share that must stay in the pool after a move',
      showRaw: true,
      tone: 'ink',
    },
    {
      key: 'maxTwapDeviation',
      label: 'Stay near the average price',
      min: 0,
      max: 1200,
      step: 20,
      format: twapDeviationText,
      helper: 'blocks moves during sudden spikes, 0 turns it off',
      showRaw: false,
      tone: 'cobalt',
    },
  ];
}

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];

/** Small counts in words ("three strategies"), figures beyond eight. */
export function numberWord(count: number): string {
  return NUMBER_WORDS[count] ?? String(count);
}

/** "Up to 171 when comparing three strategies.": the cap follows the number of strategies. */
export function historyHelper(maxWindow: number, candidateCount: number): string {
  if (candidateCount <= 0) return `Up to ${grouped(maxWindow)} prices.`;
  const noun = candidateCount === 1 ? 'strategy' : 'strategies';
  return `Up to ${grouped(maxWindow)} when comparing ${numberWord(candidateCount)} ${noun}.`;
}

export const historyText = (value: number) =>
  `${grouped(value)} ${value === 1 ? 'price' : 'prices'}`;

/** The rule messages of an invalid sandbox, range first, each with the contract term it is about. */
export function validationLines(
  validation: ValidationErrors,
): { key: string; term: string | null; message: string }[] {
  const lines: { key: string; term: string | null; message: string }[] = [];
  if (validation.range) lines.push({ key: 'range', term: null, message: validation.range });
  for (const key of RAIL_KEYS) {
    const message = validation[key];
    if (message) lines.push({ key, term: key, message });
  }
  return lines;
}

/* ----------------------------------------------------------------- strategy */

export type BadgeTone = 'lime' | 'info' | 'neutral';

export interface StrategyCopy {
  /** False for an address that is not one of this network's three strategies. */
  known: boolean;
  key: StrategyKey;
  /** "TrailingRange"; an unknown address keeps its "Custom (0x1234…abcd)" name. */
  title: string;
  /** The tag on the card when the strategy is not the leader. */
  badge: string;
  badgeTone: Exclude<BadgeTone, 'lime'>;
  description: string;
}

/** Name, tag and description of a compared strategy. An unknown contract never borrows Hold's copy. */
export function strategyCopy(address: Address, lookup: Map<string, StrategyMeta>): StrategyCopy {
  const meta = getStrategyMetaByAddress(address, lookup);
  const known = lookup.has(address.toLowerCase());
  if (!known) {
    return {
      known,
      key: meta.key,
      title: meta.name,
      badge: meta.badge,
      badgeTone: 'neutral',
      description: meta.tagline,
    };
  }
  const badge = STRATEGY_TAGS[meta.key];
  return {
    known,
    key: meta.key,
    title: meta.shortName,
    badge: badge.text,
    badgeTone: badge.tone,
    description: STRATEGY_DESCRIPTIONS[meta.key],
  };
}

/* ------------------------------------------------------------------ results */

export type ResultDirection = 'up' | 'down' | 'flat';

export function directionOf(sign: ScoredCompareRow['delta']['sign']): ResultDirection {
  if (sign === 'pos') return 'up';
  if (sign === 'neg') return 'down';
  return 'flat';
}

export const stepsText = (steps: number) =>
  `${grouped(steps)} ${steps === 1 ? 'price step' : 'price steps'}`;

export interface ResultHeadline {
  headline: string;
  sub: string;
  /** Address of the leading strategy; null when nothing beat doing nothing. */
  leader: Address | null;
}

/**
 * The banner. The leader is the row the data layer marked: the highest replay value that is
 * also ahead of its own benchmark. With no such row, nobody is named.
 */
export function resultHeadline(
  rows: readonly ScoredCompareRow[],
  lookup: Map<string, StrategyMeta>,
): ResultHeadline {
  const steps = rows[0]?.replay.steps ?? 0;
  const leader = rows.find((row) => row.isLeader);
  if (!leader) {
    return {
      headline: 'No strategy beat doing nothing',
      sub: `Across ${stepsText(steps)} of real pool history, before fees.`,
      leader: null,
    };
  }
  const pct = typographicMinus(leader.delta.pctText).replace(/^\+/, '');
  // A leader is ahead by definition, so a gain that rounds to 0.00% is said in words.
  const gain = pct === '0.00%' ? 'less than 0.01%' : pct;
  return {
    headline: `${strategyCopy(leader.strategy, lookup).title} beat doing nothing by ${gain}`,
    sub: `Across ${stepsText(steps)} of real pool history, before its fee.`,
    leader: leader.strategy,
  };
}

/** "20.0000": a replay value in token 1, always four decimals. */
export function valueText(wei: bigint): string {
  return displayTokenAmount(wei, { digits: 4 });
}

/** "+0.46% vs doing nothing", "−0.20% vs doing nothing", "0.00%, same as doing nothing". */
export function deltaLine(delta: ScoredCompareRow['delta']): string {
  const pct = typographicMinus(delta.pctText);
  return delta.sign === 'flat' ? `${pct}, same as doing nothing` : `${pct} vs doing nothing`;
}

/** "+0.46% (+46.1 bps)": the table's difference cell, percent first and the contract unit after. */
export function differenceText(delta: ScoredCompareRow['delta']): string {
  return `${typographicMinus(delta.pctText)} (${typographicMinus(delta.bpsText)})`;
}

/** "3, plus 1 blocked by your rules", "2, none blocked", "None, by design" (Hold never moves). */
export function movesText(moves: number, rejected: number, neverMoves = false): string {
  if (moves === 0 && rejected === 0) return neverMoves ? 'None, by design' : 'None';
  if (rejected === 0) return `${grouped(moves)}, none blocked`;
  const blocked = `${grouped(rejected)} blocked by your rules`;
  return moves === 0 ? `None, ${blocked}` : `${grouped(moves)}, plus ${blocked}`;
}

function counted(count: number, one: string, many: string): string {
  return `${grouped(count)} ${count === 1 ? one : many}`;
}

/** "1 win · 0 ties · 0 losses"; "Nothing settled yet" while the registry has no result. */
export function trackRecordText(wins: number, ties: number, losses: number): string {
  if (wins === 0 && ties === 0 && losses === 0) return 'Nothing settled yet';
  return [
    counted(wins, 'win', 'wins'),
    counted(ties, 'tie', 'ties'),
    counted(losses, 'loss', 'losses'),
  ].join(' · ');
}

/** "[+60, +300]": the table's final range. */
export function bracketRange(lower: number, upper: number): string {
  return `[${displayTick(lower)}, ${displayTick(upper)}]`;
}

/** The meter's width, one decimal as the old bar had: "53.9%". */
export function meterWidth(barWidthPct: number): string {
  return `${barWidthPct.toFixed(1)}%`;
}

/* ------------------------------------------------------------------- errors */

export type ReplayProblem = 'history' | 'unreachable' | 'other';

/**
 * Why the replay did not come back: the pool has fewer than two recorded prices, the node did
 * not answer, or anything else the contract or the node said.
 */
export function replayProblemOf(error: unknown): ReplayProblem {
  const plain = describeError(error);
  if (plain.code === 'NotEnoughHistory') return 'history';
  if (plain.kind === 'network') return 'unreachable';
  return 'other';
}
