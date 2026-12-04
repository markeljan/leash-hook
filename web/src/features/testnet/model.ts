import { type Address, maxInt256, parseUnits, zeroAddress } from 'viem';
import { isNativeToken0 } from '../../data';
import type { DeploymentManifest } from '../../generated/deployments';
import { formatTick, isNonZeroAddress } from '../../lib/format';
import { MAX_TICK, MIN_TICK } from '../../lib/guardrails';

/**
 * The rules of "Testnet tools", without React: the quick targets, which token a swap spends,
 * the form's checks with the old panel's exact sentences, and what the faucet mints.
 * Ported from the old swap panel (`executeSwapToTick`) and the old faucet (`handleMintFaucet`).
 */

// Module scope: a BigInt literal inside a component switches React Compiler off for it.
const ZERO = 0n;

/** Both demo tokens (and ETH) have 18 decimals; `decimals()` is never read, as before. */
export const TOKEN_DECIMALS = 18;

/** The quick targets, in the order they are drawn. */
export const PRESET_TICKS = [-310, -130, 0, 130, 310] as const;

export const DEFAULT_TARGET_TICK = 310;

/** The ceiling the form starts with, and what a blank ceiling means. */
export const DEFAULT_MAX_IN_TEXT = '500000';

/** What one press of the faucet mints of each token: 1,000 tokens in wei. */
export const FAUCET_AMOUNT = parseUnits('1000', TOKEN_DECIMALS);

export interface SwapFormState {
  /** The target tick as typed. */
  targetText: string;
  /** The spend ceiling as typed, in whole tokens. */
  maxInText: string;
}

export const DEFAULT_SWAP_FORM: SwapFormState = {
  targetText: String(DEFAULT_TARGET_TICK),
  maxInText: DEFAULT_MAX_IN_TEXT,
};

/* -------------------------------------------------------------------------------------------
 * Availability
 * ---------------------------------------------------------------------------------------- */

/** The demo router exists on this network: swaps can be sent. */
export function isRouterAvailable(isReady: boolean, manifest: DeploymentManifest): boolean {
  return isReady && isNonZeroAddress(manifest.swapRouter);
}

export type ToolsStatus = 'not-deployed' | 'not-testnet' | 'ready';

/**
 * Whether this network has anything for this screen. The tools mint demo tokens, so they are
 * offered on test networks only; a network without contracts gets the not-deployed state.
 */
export function toolsStatusOf(isReady: boolean, isTestnet: boolean): ToolsStatus {
  if (!isReady) return 'not-deployed';
  if (!isTestnet) return 'not-testnet';
  return 'ready';
}

export type PriceNow =
  | { kind: 'loading' }
  | { kind: 'unreachable' }
  /** The pool has no recorded price yet. */
  | { kind: 'empty' }
  | { kind: 'live'; tick: number };

/** What the "Price now" chip can say, from the telemetry query. Cached data wins over a failed refresh. */
export function priceNowOf(telemetry: {
  data: { latestTick: number | null } | undefined;
  isError: boolean;
}): PriceNow {
  if (telemetry.data === undefined) {
    return telemetry.isError ? { kind: 'unreachable' } : { kind: 'loading' };
  }
  const { latestTick } = telemetry.data;
  return latestTick === null ? { kind: 'empty' } : { kind: 'live', tick: latestTick };
}

/* -------------------------------------------------------------------------------------------
 * Target tick and direction
 * ---------------------------------------------------------------------------------------- */

/** The number the target input stands for. Blank is not a tick (it is `NaN`, so it fails the check). */
export function targetTickOf(text: string): number {
  const trimmed = text.trim();
  return trimmed === '' ? Number.NaN : Number(trimmed);
}

export function isValidTargetTick(tick: number): boolean {
  return Number.isInteger(tick) && tick >= MIN_TICK && tick <= MAX_TICK;
}

/**
 * True when the swap pushes the price down (the contract's `zeroForOne`): the target is below
 * the last recorded tick. With no recorded tick the sign of the target decides.
 */
export function isPushDown(targetTick: number, latestTick: number | null): boolean {
  return latestTick !== null ? targetTick < latestTick : targetTick < 0;
}

export interface SpendToken {
  /** True: the swap sells token 0 and the price goes down. */
  pushDown: boolean;
  /** The token that is spent, topped up and approved. */
  token: Address;
  symbol: string;
  /** The token the opposite direction spends. */
  otherSymbol: string;
  /** True when the spend token is the chain's native currency: nothing to mint or approve. */
  isNative: boolean;
}

/** Which token a swap to `targetTick` spends: token 0 on the way down, token 1 on the way up. */
export function spendTokenOf(
  manifest: DeploymentManifest,
  targetTick: number,
  latestTick: number | null,
): SpendToken {
  const { currency0, currency1, token0Symbol, token1Symbol } = manifest.demoPool;
  const pushDown = isPushDown(targetTick, latestTick);
  const token = pushDown ? currency0 : currency1;
  return {
    pushDown,
    token,
    symbol: pushDown ? token0Symbol : token1Symbol,
    otherSymbol: pushDown ? token1Symbol : token0Symbol,
    isNative: token.toLowerCase() === zeroAddress,
  };
}

export type PresetDirection = 'up' | 'down' | 'same';

/**
 * The arrow on a quick target, relative to the last recorded tick (with none: the sign of the
 * target, as before). 'same' is the tile the pool is already at: it cannot be pressed.
 */
export function presetDirectionOf(tick: number, latestTick: number | null): PresetDirection {
  if (latestTick !== null && tick === latestTick) return 'same';
  const isUp = latestTick !== null ? tick > latestTick : tick > 0;
  return isUp ? 'up' : 'down';
}

/* -------------------------------------------------------------------------------------------
 * The form's checks (the old panel's sentences, word for word)
 * ---------------------------------------------------------------------------------------- */

export const ROUTER_MISSING_MESSAGE = 'DemoPoolRouter is not configured on this network.';
export const TARGET_RANGE_MESSAGE = `Target tick must be an integer between ${MIN_TICK} and ${MAX_TICK}.`;
export const MAX_IN_MESSAGE = 'Enter a valid positive Max Input Amount.';

export function alreadyAtTickMessage(tick: number): string {
  return `Pool is already at tick ${formatTick(tick)}. Choose a different target tick.`;
}

/**
 * The spend ceiling in wei. Blank means 500000 tokens. `null` when the text is not a number,
 * is zero or negative, or is above what the router accepts (`maxInt256`, its `InvalidAmount`).
 */
export function parseMaxAmountIn(text: string): bigint | null {
  let amount: bigint;
  try {
    amount = parseUnits(text.trim() || DEFAULT_MAX_IN_TEXT, TOKEN_DECIMALS);
  } catch {
    return null;
  }
  if (amount <= ZERO || amount > maxInt256) return null;
  return amount;
}

export type SwapField = 'router' | 'target' | 'maxIn';

export type SwapCheck =
  | { ok: true; targetTick: number; maxAmountIn: bigint }
  | { ok: false; field: SwapField; message: string };

export interface SwapCheckInput {
  /** The tick to swap to: the typed target, or the quick target that was pressed. */
  targetTick: number;
  maxInText: string;
  /** `useTelemetry().data.latestTick`; `null` when the pool has no recorded price (or none was read). */
  latestTick: number | null;
  routerAvailable: boolean;
}

/**
 * The old panel's checks 3 to 6, in its order: router, target tick, "already there", ceiling.
 * Checks 1 and 2 (a wallet, on the right network) are the transaction runner's.
 */
export function checkSwap(input: SwapCheckInput): SwapCheck {
  const { targetTick, maxInText, latestTick, routerAvailable } = input;
  if (!routerAvailable) return { ok: false, field: 'router', message: ROUTER_MISSING_MESSAGE };
  if (!isValidTargetTick(targetTick)) {
    return { ok: false, field: 'target', message: TARGET_RANGE_MESSAGE };
  }
  if (latestTick !== null && targetTick === latestTick) {
    return { ok: false, field: 'target', message: alreadyAtTickMessage(targetTick) };
  }
  const maxAmountIn = parseMaxAmountIn(maxInText);
  if (maxAmountIn === null) return { ok: false, field: 'maxIn', message: MAX_IN_MESSAGE };
  return { ok: true, targetTick, maxAmountIn };
}

/* -------------------------------------------------------------------------------------------
 * Faucet
 * ---------------------------------------------------------------------------------------- */

export interface FaucetToken {
  /** 0 or 1: which side of the pool. */
  index: 0 | 1;
  address: Address;
  symbol: string;
}

/**
 * The tokens the faucet mints, in order: token 0 unless it is the native currency (or unset),
 * then token 1 unless it is unset.
 */
export function faucetTokensOf(manifest: DeploymentManifest): FaucetToken[] {
  const { currency0, currency1, token0Symbol, token1Symbol } = manifest.demoPool;
  const tokens: FaucetToken[] = [];
  if (!isNativeToken0(manifest) && isNonZeroAddress(currency0)) {
    tokens.push({ index: 0, address: currency0, symbol: token0Symbol });
  }
  if (isNonZeroAddress(currency1)) {
    tokens.push({ index: 1, address: currency1, symbol: token1Symbol });
  }
  return tokens;
}

export interface FaucetCopy {
  /** The button. */
  action: string;
  /** The line under the button. */
  confirmations: string;
  /** The success sentence. Names only what was minted. */
  success: string;
}

/** The faucet's wording for the tokens it really mints (one confirmation each). */
export function faucetCopyOf(tokens: readonly FaucetToken[]): FaucetCopy {
  const [first, second] = tokens;
  if (first === undefined) {
    return {
      action: 'Mint demo tokens',
      confirmations: 'This network has no demo tokens to mint.',
      success: 'Nothing was minted.',
    };
  }
  if (second === undefined) {
    return {
      action: `Mint 1,000 ${first.symbol}`,
      confirmations: 'One wallet confirmation.',
      success: `Minted 1,000 ${first.symbol}.`,
    };
  }
  return {
    action: 'Mint 1,000 of each',
    confirmations: 'Two wallet confirmations, one per token.',
    success: `Minted 1,000 ${first.symbol} and 1,000 ${second.symbol}.`,
  };
}
