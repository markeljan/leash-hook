import { parseUnits } from 'viem';
import type { TokenBalances } from '../../data';
import type { DeploymentManifest } from '../../generated/deployments';
import { displayTick, displayTickPrice, displayTickRange } from '../../lib/display';
import { formatBpsPercent } from '../../lib/format';
import {
  DEFAULT_GUARDRAILS,
  type GuardrailsConfig,
  type ValidationErrors,
  validateGuardrailsAndRange,
} from '../../lib/guardrails';
import type { StrategyKey } from '../../lib/strategies';
import { amountUsd, type TokenPrices } from '../../lib/usd';

/**
 * Pure logic of the "Open a position" screen: the form, its checks and the sentences drawn from
 * it. Nothing here reads the chain or touches React; the on-chain writes are in `depositSteps.ts`.
 */

// Module scope: a BigInt literal inside a component switches React Compiler off for it.
const ZERO = 0n;
const TOKEN_DECIMALS = 18;

export interface DepositFormState {
  strategyKey: StrategyKey;
  tickLower: number;
  tickUpper: number;
  rails: GuardrailsConfig;
  autoRebalance: boolean;
  /** Free text, parsed with 18 decimals. Blank means zero. */
  amount0: string;
  amount1: string;
}

/** The old form's defaults: TrailingRange, -120 to 120, the default rules, automatic on, 10 / 10. */
export const DEFAULT_DEPOSIT_FORM: DepositFormState = {
  strategyKey: 'trailing',
  tickLower: -120,
  tickUpper: 120,
  rails: DEFAULT_GUARDRAILS,
  autoRebalance: true,
  amount0: '10',
  amount1: '10',
};

/** "Set both to": each sets both amounts. */
export const QUICK_AMOUNTS = [10, 50, 100] as const;

/** The design's plain wording of the presets in `GUARDRAIL_PRESETS` (same ids, same values). */
export const PRESET_COPY: Record<string, { label: string; description: string }> = {
  'demo-default': {
    label: 'Demo balanced',
    description: 'Matches the demo pool: 120 each side, 4 moves a day.',
  },
  'tight-scalp': {
    label: 'Tight concentration',
    description: 'Narrow 120 to 300 band, more moves allowed.',
  },
  'wide-vol': {
    label: 'Volatility adaptive',
    description: 'Wide 180 to 1,200 allowance so the range can resize.',
  },
  'strict-vault': {
    label: 'Strict guardrails',
    description: 'Stays close to the average price, few moves.',
  },
};

export const AMOUNT_POSITIVE_MESSAGE = 'Enter a positive deposit amount for at least one token.';
export const AMOUNT_FORMAT_MESSAGE = 'Invalid token amount format.';
export const AMOUNT_FALLBACK_MESSAGE = 'Invalid amounts.';
export const RULES_FALLBACK_MESSAGE = 'Fix guardrail validation errors before depositing.';
export const STRATEGY_MISSING_MESSAGE = 'Selected strategy address is not configured.';

export type ParsedAmounts =
  | { amount0: bigint; amount1: bigint; error: null }
  | { amount0?: undefined; amount1?: undefined; error: string };

/**
 * The amounts typed, in wei. Blank means zero; one side may be zero, not both; anything
 * `parseUnits` refuses ("abc", "1,000", "1e3") is a format error.
 */
export function parseDepositAmounts(amount0Input: string, amount1Input: string): ParsedAmounts {
  try {
    const text0 = amount0Input.trim();
    const text1 = amount1Input.trim();
    const amount0 = text0 ? parseUnits(text0, TOKEN_DECIMALS) : ZERO;
    const amount1 = text1 ? parseUnits(text1, TOKEN_DECIMALS) : ZERO;
    if (amount0 < ZERO || amount1 < ZERO || (amount0 === ZERO && amount1 === ZERO)) {
      return { error: AMOUNT_POSITIVE_MESSAGE };
    }
    return { amount0, amount1, error: null };
  } catch {
    return { error: AMOUNT_FORMAT_MESSAGE };
  }
}

/** The pool's tick spacing, with the old fallback for a manifest that has none. */
export function spacingOf(manifest: DeploymentManifest): number {
  return manifest.demoPool.tickSpacing || 60;
}

export function validateDepositForm(
  form: DepositFormState,
  manifest: DeploymentManifest,
): ValidationErrors {
  return validateGuardrailsAndRange(
    form.rails,
    spacingOf(manifest),
    form.tickLower,
    form.tickUpper,
  );
}

/** The order in which the old form reported a broken rule: the range first, then each rule. */
export const VALIDATION_ORDER = [
  'range',
  'minWidth',
  'maxWidth',
  'maxDrift',
  'maxMovesPerDay',
  'minDeployedBps',
  'maxTwapDeviation',
] as const satisfies readonly (keyof ValidationErrors)[];

export type ValidationKey = (typeof VALIDATION_ORDER)[number];

/** The first broken rule, with its key (the contract term for the mono line). */
export function firstValidationIssue(
  errors: ValidationErrors,
): { key: ValidationKey; message: string } | null {
  for (const key of VALIDATION_ORDER) {
    const message = errors[key];
    if (message) return { key, message };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// "Keep at least this much working": edited as a percentage, stored as basis points
// ---------------------------------------------------------------------------------------------

/** 5000 -> "50", 5250 -> "52.5". */
export function bpsToPercentText(bps: number): string {
  return String(bps / 100);
}

/** "52.5" -> 5250. A cleared field is 0, as every number input of the old form. */
export function percentTextToBps(text: string): number {
  return Math.round(Number(text) * 100);
}

// ---------------------------------------------------------------------------------------------
// Approvals and balances (hints only: the deposit steps read the allowance again)
// ---------------------------------------------------------------------------------------------

/**
 * `native`: token 0 is ETH, nothing to approve. `none`: the amount is zero, nothing to approve.
 * `needed`: the allowance read is below the amount. `approved`: it covers the amount.
 * `unknown`: no allowance read yet (no wallet, still loading) or the amount cannot be parsed.
 */
export type ApprovalState = 'native' | 'none' | 'needed' | 'approved' | 'unknown';

export interface ApprovalHint {
  token0: ApprovalState;
  token1: ApprovalState;
  /** The old form's two flags. */
  needsApprove0: boolean;
  needsApprove1: boolean;
}

function approvalOf(amount: bigint | undefined, allowance: bigint | undefined): ApprovalState {
  if (amount === undefined) return 'unknown';
  if (amount === ZERO) return 'none';
  if (allowance === undefined) return 'unknown';
  return allowance < amount ? 'needed' : 'approved';
}

export function approvalHint(
  native0: boolean,
  parsed: ParsedAmounts,
  balances: TokenBalances | null | undefined,
): ApprovalHint {
  const token0 = native0 ? 'native' : approvalOf(parsed.amount0, balances?.allow0);
  const token1 = approvalOf(parsed.amount1, balances?.allow1);
  return {
    token0,
    token1,
    needsApprove0: token0 === 'needed',
    needsApprove1: token1 === 'needed',
  };
}

export interface WalletAsk {
  key: 'approve0' | 'approve1' | 'deposit';
  /** `todo` rows are numbered in order; a `done` row has a check instead. */
  state: 'todo' | 'done';
  n?: number;
  text: string;
}

/** "Your wallet will ask you to": the approvals still needed, the ones already there, the deposit. */
export function walletAsks(
  hint: ApprovalHint,
  token0Symbol: string,
  token1Symbol: string,
): WalletAsk[] {
  const rows: WalletAsk[] = [];
  let n = 0;
  const tokens = [
    { key: 'approve0', state: hint.token0, symbol: token0Symbol },
    { key: 'approve1', state: hint.token1, symbol: token1Symbol },
  ] as const;
  for (const token of tokens) {
    if (token.state === 'needed') {
      n += 1;
      rows.push({
        key: token.key,
        state: 'todo',
        n,
        text: `Approve ${token.symbol} for LeashHook`,
      });
    } else if (token.state === 'unknown') {
      n += 1;
      rows.push({
        key: token.key,
        state: 'todo',
        n,
        text: `Approve ${token.symbol} for LeashHook, if needed`,
      });
    } else if (token.state === 'approved') {
      rows.push({ key: token.key, state: 'done', text: `${token.symbol} is already approved` });
    }
  }
  rows.push({ key: 'deposit', state: 'todo', n: n + 1, text: 'Confirm the deposit' });
  return rows;
}

/** Symbols of the tokens the wallet holds less of than the amount typed. Empty when unknown. */
export function shortTokens(
  parsed: ParsedAmounts,
  balances: TokenBalances | null | undefined,
  token0Symbol: string,
  token1Symbol: string,
): string[] {
  if (!balances || parsed.amount0 === undefined) return [];
  const short: string[] = [];
  if (parsed.amount0 > balances.bal0) short.push(token0Symbol);
  if (parsed.amount1 > balances.bal1) short.push(token1Symbol);
  return short;
}

/** The quick amount both fields are set to, or null. */
export function selectedQuickAmount(parsed: ParsedAmounts): number | null {
  if (parsed.amount0 === undefined || parsed.amount0 !== parsed.amount1) return null;
  for (const amount of QUICK_AMOUNTS) {
    if (parsed.amount0 === parseUnits(String(amount), TOKEN_DECIMALS)) return amount;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// USD
// ---------------------------------------------------------------------------------------------

/** The amount typed as a number of tokens, or null when it is not one ("1,000", "abc", "-1"). */
export function amountTextValue(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '') return 0;
  if (!/^\d*\.?\d*$/.test(trimmed) || trimmed === '.') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

export interface DepositUsd {
  usd0: number | null;
  usd1: number | null;
  /** Null when either side has no price or no valid amount. */
  total: number | null;
}

/** Each amount typed in USD (LUSD at $1, LETH at the pool price) and their sum. */
export function depositUsd(
  form: Pick<DepositFormState, 'amount0' | 'amount1'>,
  token0Symbol: string,
  token1Symbol: string,
  prices: TokenPrices | null,
): DepositUsd {
  const amount0 = amountTextValue(form.amount0);
  const amount1 = amountTextValue(form.amount1);
  const usd0 = amount0 === null ? null : amountUsd(amount0, token0Symbol, prices);
  const usd1 = amount1 === null ? null : amountUsd(amount1, token1Symbol, prices);
  return { usd0, usd1, total: usd0 === null || usd1 === null ? null : usd0 + usd1 };
}

// ---------------------------------------------------------------------------------------------
// Sentences
// ---------------------------------------------------------------------------------------------

function grouped(value: number): string {
  return value.toLocaleString('en-US');
}

/** The accessible sentence of the range track. */
export function describeRange(tickLower: number, tickUpper: number, price: number | null): string {
  const lower = Math.min(tickLower, tickUpper);
  const upper = Math.max(tickLower, tickUpper);
  const range = `Your range covers ticks ${displayTick(lower)} to ${displayTick(upper)}.`;
  if (price === null) return range;
  const where = price < lower ? 'below it' : price >= upper ? 'above it' : 'inside it';
  return `${range} The current price, tick ${displayTick(price)}, is ${where}.`;
}

/** "Width 240 ticks, in steps of 60." The width is left out while the range is upside down. */
export function widthSentence(tickLower: number, tickUpper: number, spacing: number): string {
  const width = tickUpper - tickLower;
  if (!Number.isFinite(width) || width <= 0) return `Ticks move in steps of ${grouped(spacing)}.`;
  return `Width ${grouped(width)} ticks, in steps of ${grouped(spacing)}.`;
}

/** The helper under a tick input: the price at that tick, token 1 per token 0. */
export function tickPriceHelper(tick: number, token0Symbol: string, token1Symbol: string): string {
  return `Price ${displayTickPrice(tick)} ${token1Symbol} per ${token0Symbol}`;
}

/** The three lines of "Guardrails" in the review. */
export function guardrailLines(rails: GuardrailsConfig): [string, string, string] {
  const moves =
    rails.maxMovesPerDay === 0
      ? 'Moves paused'
      : rails.maxMovesPerDay === 1
        ? '1 move a day'
        : `${grouped(rails.maxMovesPerDay)} moves a day`;
  return [
    `${grouped(rails.minWidth)} to ${grouped(rails.maxWidth)} wide · shift up to ${grouped(rails.maxDrift)}`,
    `${moves} · ${formatBpsPercent(rails.minDeployedBps)} working`,
    rails.maxTwapDeviation === 0
      ? 'Average price check off'
      : `Within ${grouped(rails.maxTwapDeviation)} of average`,
  ];
}

export interface ReviewRange {
  ticks: string;
  prices: string;
}

/** The range in ticks, over the same range as prices. */
export function reviewRange(tickLower: number, tickUpper: number): ReviewRange {
  return {
    ticks: displayTickRange(tickLower, tickUpper),
    prices: `${displayTickPrice(tickLower)} to ${displayTickPrice(tickUpper)}`,
  };
}

export interface FeeCopy {
  value: string;
  sub: string | null;
}

/** The strategy's fee in words. `undefined`: not read yet, or no comparison to take it from. */
export function feeCopy(perfFeeBps: number | undefined): FeeCopy {
  if (perfFeeBps === undefined) {
    return { value: 'Only on gains above your benchmark', sub: 'Set by the strategy' };
  }
  if (perfFeeBps === 0) return { value: 'None', sub: 'This strategy takes no fee' };
  return {
    value: `${formatBpsPercent(perfFeeBps)} of gains above your benchmark`,
    sub: 'Nothing if it does not beat it',
  };
}

/** What the success notice says. The old form also named the automatic moves only when on. */
export function successCopy(
  strategyName: string,
  autoRebalance: boolean,
): { title: string; detail: string; message: string } {
  const title = `Position opened with ${strategyName}.`;
  const detail = autoRebalance ? 'Automatic moves are on.' : 'Automatic moves are off.';
  return { title, detail, message: `${title} ${detail}` };
}
