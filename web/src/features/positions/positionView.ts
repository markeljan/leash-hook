/**
 * Pure wording and numbers of the My positions screen: everything a card, a pill or a dialog
 * says is derived here from live data, so it can be tested without rendering.
 */
import {
  type HydratedPosition,
  hasRebalanced,
  movesTodayOf,
  type PositionPill,
  type PositionsData,
  positionGain,
  previewKindOf,
} from '../../data';
import {
  displaySignedTokenAmount,
  displayTick,
  displayTickRange,
  displayTokenAmount,
  typographicMinus,
} from '../../lib/display';
import { computeValueDelta, formatBpsPercent } from '../../lib/format';
import type { GuardrailsConfig, ValidationErrors } from '../../lib/guardrails';
import { STRATEGY_ORDER, type StrategyKey } from '../../lib/strategies';
import type { RangeTrackLabel, TickRange, TrendDirection } from '../../ui';

const ZERO = 0n;
const EM_DASH = '—';

/* -------------------------------------------------------------------------- */
/* Lookup by number                                                            */
/* -------------------------------------------------------------------------- */

export const LOOKUP_NOT_A_NUMBER = 'Enter a whole position number, for example 1.';
export const LOOKUP_BELOW_ONE = 'Position numbers start at 1.';

export type LookupResult = { ok: true; id: bigint } | { ok: false; message: string };

/** The old lookup rules: digits only after trimming, then above zero. */
export function parseLookup(input: string): LookupResult {
  const cleaned = input.trim();
  if (!/^\d+$/.test(cleaned)) return { ok: false, message: LOOKUP_NOT_A_NUMBER };
  const id = BigInt(cleaned);
  if (id <= ZERO) return { ok: false, message: LOOKUP_BELOW_ONE };
  return { ok: true, id };
}

/* -------------------------------------------------------------------------- */
/* Filter pills                                                                */
/* -------------------------------------------------------------------------- */

export interface PillView {
  id: bigint;
  /** Strategy contract, when it is known (not for the plain picks shown while loading). */
  strategy: HydratedPosition['strategy'] | null;
  autoRebalance: boolean;
  pinned: boolean;
  /** Its card is in the list right now. */
  shown: boolean;
  /** Pinned, the list has loaded, and no live position has this number. */
  missing: boolean;
}

/**
 * The quick picks: the first five live positions, then every pinned number that is not among
 * them (so each pin can be taken off again). While the list has not loaded, plain numbers.
 */
export function pillViews(
  data: PositionsData | undefined,
  fallbackIds: readonly bigint[],
  pinnedIds: readonly bigint[],
): PillView[] {
  const pinned = new Set(pinnedIds.map((id) => id.toString()));
  const shown = new Map((data?.positions ?? []).map((p) => [p.id.toString(), p]));
  const seeded: readonly (PositionPill | { id: bigint })[] =
    data?.seededPills ?? fallbackIds.map((id) => ({ id }));

  const pills: PillView[] = seeded.map((pill) => {
    const key = pill.id.toString();
    return {
      id: pill.id,
      strategy: 'strategy' in pill ? pill.strategy : null,
      autoRebalance: 'autoRebalance' in pill ? pill.autoRebalance : false,
      pinned: pinned.has(key),
      // Until the list has loaded, a pinned number counts as shown: it is about to be.
      shown: data ? shown.has(key) : pinned.has(key),
      missing: false,
    };
  });

  const listed = new Set(pills.map((pill) => pill.id.toString()));
  for (const id of pinnedIds) {
    const key = id.toString();
    if (listed.has(key)) continue;
    listed.add(key);
    const position = shown.get(key);
    pills.push({
      id,
      strategy: position ? position.strategy : null,
      autoRebalance: position ? position.autoRebalance : false,
      pinned: true,
      shown: data ? position !== undefined : true,
      missing: data !== undefined && position === undefined,
    });
  }
  return pills;
}

/* -------------------------------------------------------------------------- */
/* Status of the proposed move                                                 */
/* -------------------------------------------------------------------------- */

export type StatusKind = 'move-ready' | 'blocked' | 'waiting' | 'settled-moved' | 'settled';

export interface PositionStatus {
  kind: StatusKind;
  /** The sentence of the status chip. */
  text: string;
  /** The same in the lower-case form of the compact card's summary line. */
  summary: string;
  /** The range the strategy wants, when it wants one. */
  proposed: (TickRange & { blocked: boolean }) | null;
}

/** The four-way reading of `previewPoke`, in the redesign's words. */
export function positionStatus(position: HydratedPosition, mine: boolean): PositionStatus {
  const kind = previewKindOf(position);
  const { preview } = position;
  if (preview.status === 'ready' && (kind === 'move-ready' || kind === 'blocked')) {
    const range = displayTickRange(preview.newLower, preview.newUpper);
    const blocked = kind === 'blocked';
    const whose = mine ? 'your rules' : "the owner's rules";
    return {
      kind,
      text: blocked ? `Blocked by ${whose}: ${range}` : `A move is ready: ${range}`,
      summary: blocked ? `a move to ${range} is blocked by ${whose}` : `a move is ready: ${range}`,
      proposed: { lower: preview.newLower, upper: preview.newUpper, blocked },
    };
  }
  if (kind === 'waiting') {
    return {
      kind,
      text: 'Waiting for a closed block',
      summary: 'waiting for a closed block',
      proposed: null,
    };
  }
  if (kind === 'settled-moved') {
    return {
      kind,
      text: 'Moved on its own. In position.',
      summary: 'moved on its own, in position',
      proposed: null,
    };
  }
  return { kind: 'settled', text: 'No move needed', summary: 'no move needed', proposed: null };
}

/* -------------------------------------------------------------------------- */
/* Tiles                                                                       */
/* -------------------------------------------------------------------------- */

/** Moves used out of the daily limit, corrected for the UTC day the contract's counter belongs to. */
export function movesText(position: HydratedPosition, nowMs?: number): string {
  const moves = movesTodayOf(position, nowMs);
  const base = `${moves.used} of ${moves.limit.toLocaleString('en-US')} moves used today`;
  if (moves.prior > 0) {
    return `${base} (${moves.prior} earlier)`;
  }
  return base;
}

/** An idle amount: two decimals, a bare "0" for nothing. */
export function idleAmountText(wei: bigint): string {
  return wei === ZERO ? '0' : displayTokenAmount(wei, { digits: 2 });
}

/** A fee amount: five decimals, a bare "0" for nothing. */
export function feeAmountText(wei: bigint): string {
  return wei === ZERO ? '0' : displayTokenAmount(wei, { digits: 5 });
}

export interface WorthView {
  /** Four decimals, or a dash when the value could not be read. */
  actual: string;
  bench: string;
  /** Signed percent, then the same in basis points in brackets. */
  deltaText: string;
  direction: TrendDirection;
  /** Signed, five decimals; a bare "0" for no gain. */
  gainText: string;
  hasGain: boolean;
  /** The strategy's fee rate as a percent. */
  feePercent: string;
  /** Five decimals; a bare "0" for no fee. */
  feeText: string;
  /** False when `performance(id)` could not be read. */
  known: boolean;
}

export function worthView(position: HydratedPosition): WorthView {
  const gain = positionGain(position);
  const known = position.actualValue !== null && position.benchValue !== null;
  const delta = computeValueDelta(gain.actual, gain.bench);
  return {
    actual: known ? displayTokenAmount(gain.actual, { digits: 4 }) : EM_DASH,
    bench: known ? displayTokenAmount(gain.bench, { digits: 4 }) : EM_DASH,
    deltaText: known
      ? `${typographicMinus(delta.pctText)} (${typographicMinus(delta.bpsText)})`
      : 'Could not read the value',
    direction: !known || delta.sign === 'flat' ? 'flat' : delta.sign === 'pos' ? 'up' : 'down',
    gainText: displaySignedTokenAmount(gain.excess),
    hasGain: gain.excess > ZERO,
    feePercent: formatBpsPercent(position.perfFeeBps),
    feeText: feeAmountText(gain.estAuthorFee),
    known,
  };
}

/* -------------------------------------------------------------------------- */
/* Guardrail chips                                                             */
/* -------------------------------------------------------------------------- */

function grouped(value: number): string {
  return typographicMinus(value.toLocaleString('en-US'));
}

/** The five rule chips of a card, in the order drawn. */
export function guardrailChips(rails: GuardrailsConfig): string[] {
  const moves =
    rails.maxMovesPerDay === 0
      ? 'Moves paused (0 a day)'
      : rails.maxMovesPerDay === 1
        ? '1 move a day'
        : `${grouped(rails.maxMovesPerDay)} moves a day`;
  return [
    `Width ${grouped(rails.minWidth)} to ${grouped(rails.maxWidth)}`,
    `Shift up to ${grouped(rails.maxDrift)}`,
    moves,
    `At least ${formatBpsPercent(rails.minDeployedBps)} working`,
    rails.maxTwapDeviation === 0
      ? 'Average-price check off'
      : `Within ${grouped(rails.maxTwapDeviation)} of average price`,
  ];
}

/* -------------------------------------------------------------------------- */
/* Range track                                                                 */
/* -------------------------------------------------------------------------- */

export interface RangeTrackView {
  range: TickRange;
  benchmark: TickRange | null;
  proposed: (TickRange & { blocked: boolean }) | null;
  price: number | null;
  priceLabel: string | undefined;
  labels: RangeTrackLabel[];
  describe: string;
}

function priceSentence(position: HydratedPosition, price: number | null, whose: string): string {
  if (price === null) return '';
  const tick = displayTick(price);
  if (price < position.tickLower) return ` The current price, tick ${tick}, is below ${whose}.`;
  if (price >= position.tickUpper) return ` The current price, tick ${tick}, is above ${whose}.`;
  return ` The current price, tick ${tick}, is inside ${whose}.`;
}

/**
 * What the range track of a card draws and says. `mine` picks "your range" or "the range";
 * `price` is the pool's latest tick, or null while it is not known.
 */
export function rangeTrackView(
  position: HydratedPosition,
  price: number | null,
  mine: boolean,
): RangeTrackView {
  const status = positionStatus(position, mine);
  const moved = hasRebalanced(position);
  const range = { lower: position.tickLower, upper: position.tickUpper };
  const bench = { lower: position.benchLower, upper: position.benchUpper };
  const rangeText = displayTickRange(range.lower, range.upper);
  const benchText = displayTickRange(bench.lower, bench.upper);
  const whoseRange = mine ? 'your range' : 'the range';
  const WhoseRange = mine ? 'Your range' : 'The range';
  const labels: RangeTrackLabel[] = [];

  let describe: string;
  if (moved) {
    describe = `The benchmark range is ${benchText}. The strategy has moved ${whoseRange} to ${rangeText}.`;
    const lowest = Math.min(bench.lower, range.lower);
    const highest = Math.max(bench.upper, range.upper);
    labels.push(
      { text: 'Benchmark', at: bench.lower, row: 'top', tone: 'muted' },
      {
        text: `${WhoseRange} now`,
        at: range.upper,
        align: 'end',
        row: 'top',
        tone: 'ink',
        strong: true,
      },
      {
        text: displayTick(lowest),
        at: lowest,
        row: 'bottom',
        tone: lowest === range.lower ? 'ink' : 'muted',
      },
      {
        text: displayTick(highest),
        at: highest,
        align: 'end',
        row: 'bottom',
        tone: highest === range.upper ? 'ink' : 'muted',
      },
    );
  } else {
    describe = `${WhoseRange} is still at the benchmark, ${rangeText}.`;
    labels.push({
      text: `${WhoseRange}, ${rangeText}`,
      at: range.lower,
      row: 'bottom',
      tone: 'ink',
    });
  }

  if (status.proposed) {
    const proposedText = displayTickRange(status.proposed.lower, status.proposed.upper);
    describe += status.proposed.blocked
      ? ` The strategy proposes moving it to ${proposedText}, but ${mine ? 'your rules block' : "the owner's rules block"} that move.`
      : ` The strategy proposes moving it to ${proposedText}.`;
    labels.unshift({
      text: status.proposed.blocked ? `Blocked, ${proposedText}` : `Proposed, ${proposedText}`,
      at: status.proposed.upper,
      align: 'end',
      row: 'top',
      tone: status.proposed.blocked ? 'warning' : 'cobalt',
      strong: true,
    });
  }

  if (moved || status.proposed === null) {
    describe += priceSentence(position, price, whoseRange);
  } else if (price !== null) {
    describe += ` The current price is tick ${displayTick(price)}.`;
  }

  return {
    range,
    benchmark: moved ? bench : null,
    proposed: status.proposed,
    price,
    priceLabel: price === null ? undefined : `Price ${displayTick(price)}`,
    labels,
    describe,
  };
}

/* -------------------------------------------------------------------------- */
/* Compact card                                                                */
/* -------------------------------------------------------------------------- */

/** The one-line summary of the compact card: range, worth against the benchmark, status. */
export function compactSummary(
  position: HydratedPosition,
  token1Symbol: string,
  mine: boolean,
): string {
  const worth = worthView(position);
  const range = `Range ${displayTickRange(position.tickLower, position.tickUpper)}`;
  const value = worth.known
    ? `worth ${worth.actual} vs ${worth.bench} ${token1Symbol}`
    : 'worth not readable right now';
  return `${range} · ${value} · ${positionStatus(position, mine).summary}`;
}

/* -------------------------------------------------------------------------- */
/* Dialogs                                                                     */
/* -------------------------------------------------------------------------- */

/** The old default of the switch dialog: the first strategy that is not the current one. */
export function defaultMigrateTarget(currentKey: StrategyKey): StrategyKey {
  return STRATEGY_ORDER.find((key) => key !== currentKey) ?? 'volatility';
}

/** The sentence of the edit dialog that names the range the new limits must fit. */
export function currentRangeSentence(position: HydratedPosition): string {
  const width = position.tickUpper - position.tickLower;
  return `Your range is ${displayTickRange(position.tickLower, position.tickUpper)} right now, ${width.toLocaleString('en-US')} ticks wide.`;
}

/** The order in which the edit dialog lists (and focuses) its fields. */
export const RAIL_FIELDS = [
  'minWidth',
  'maxWidth',
  'maxDrift',
  'maxMovesPerDay',
  'minDeployedBps',
  'maxTwapDeviation',
] as const satisfies readonly (keyof GuardrailsConfig)[];

export type RailField = (typeof RAIL_FIELDS)[number];

/** The first field with an error, in the order drawn; null when only the range rule fails. */
export function firstInvalidRail(errors: ValidationErrors): RailField | null {
  return RAIL_FIELDS.find((field) => errors[field] !== undefined) ?? null;
}

/** Basis points shown as a percent in an input (a hundredth of the stored number). */
export function bpsToPercentInput(bps: number): number {
  return bps / 100;
}

/** A percent typed into an input, as basis points. A cleared input is 0, as before. */
export function percentInputToBps(value: string): number {
  return Math.round(Number(value) * 100);
}

export interface WithdrawEstimate {
  rangeText: string;
  /** Four decimals, or a dash when the value could not be read. */
  worthText: string;
  feePercent: string;
  feeText: string;
  /** Worth minus the estimated strategy fee. */
  backText: string;
}

export function withdrawEstimate(position: HydratedPosition): WithdrawEstimate {
  const gain = positionGain(position);
  const known = position.actualValue !== null;
  const back = gain.actual > gain.estAuthorFee ? gain.actual - gain.estAuthorFee : ZERO;
  return {
    rangeText: displayTickRange(position.tickLower, position.tickUpper),
    worthText: known ? displayTokenAmount(gain.actual, { digits: 4 }) : EM_DASH,
    feePercent: formatBpsPercent(position.perfFeeBps),
    feeText: feeAmountText(gain.estAuthorFee),
    backText: known ? displayTokenAmount(back, { digits: 4 }) : EM_DASH,
  };
}

/* -------------------------------------------------------------------------- */
/* List total                                                                  */
/* -------------------------------------------------------------------------- */

export interface PositionsTotal {
  /** Positions whose value could be read, and so are in the sums. */
  counted: number;
  /** Sum of what they are worth now, in token1 wei. */
  actual: bigint;
  /** Sum of what their benchmarks are worth, in token1 wei. */
  bench: bigint;
}

/** What a list of positions is worth together, against doing nothing. Unreadable ones are left out. */
export function positionsTotal(positions: readonly HydratedPosition[]): PositionsTotal {
  let counted = 0;
  let actual = ZERO;
  let bench = ZERO;
  for (const position of positions) {
    if (position.actualValue === null || position.benchValue === null) continue;
    counted += 1;
    actual += position.actualValue;
    bench += position.benchValue;
  }
  return { counted, actual, bench };
}
