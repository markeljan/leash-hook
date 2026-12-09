import {
  type Abi,
  type Address,
  BaseError,
  ContractFunctionRevertedError,
  decodeErrorResult,
  formatUnits,
  type Hex,
  isHex,
  zeroAddress,
} from 'viem';
import { backtesterAbi, demoPoolRouterAbi, leashHookAbi } from '../generated/abis';

const ZERO_BYTES32: Hex = '0x0000000000000000000000000000000000000000000000000000000000000000';

const COMBINED_ERROR_ABI: Abi = [
  ...leashHookAbi.filter((item) => item.type === 'error'),
  ...backtesterAbi.filter((item) => item.type === 'error'),
  ...demoPoolRouterAbi.filter((item) => item.type === 'error'),
];

export function isNonZeroAddress(addr?: string): addr is Address {
  return Boolean(addr && addr.toLowerCase() !== zeroAddress);
}

export function isNonZeroBytes32(hex?: string): hex is Hex {
  return Boolean(hex && hex.toLowerCase() !== ZERO_BYTES32);
}

export function shortAddress(addr: string): string {
  if (addr.length < 12) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function explorerAddressUrl(
  explorerUrl: string | undefined,
  address: string | undefined,
): string | null {
  const base = explorerUrl?.trim().replace(/\/+$/, '');
  if (!base || !isNonZeroAddress(address)) return null;
  return `${base}/address/${address}`;
}

export function formatTick(tick: number): string {
  if (tick > 0) return `+${tick}`;
  return String(tick);
}

export function tickToPrice(tick: number): number {
  return 1.0001 ** tick;
}

export function formatTokenAmount(value: bigint, decimals = 18, maxFractionDigits = 4): string {
  const raw = formatUnits(value, decimals);
  const num = Number(raw);
  if (!Number.isFinite(num)) return raw;
  if (num === 0) return '0';
  const clampedDigits = Math.max(0, Math.min(maxFractionDigits, 6));
  const minDisplay = 10 ** -clampedDigits;
  if (Math.abs(num) < minDisplay) {
    return `<${minDisplay.toFixed(clampedDigits)}`;
  }
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFractionDigits,
  });
}

export function formatBpsPercent(bps: number): string {
  return `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 2)}%`;
}

export interface DeltaMetrics {
  pctText: string;
  bpsText: string;
  sign: 'pos' | 'neg' | 'flat';
}

export function computeValueDelta(actual: bigint, bench: bigint): DeltaMetrics {
  if (bench === 0n) {
    return { pctText: '0.00%', bpsText: '0 bps', sign: 'flat' };
  }
  const diff = actual - bench;
  // Scale to 1/100th of a basis point (1e6 = 100%)
  const scaled = Number((diff * 1_000_000n) / bench);
  const pct = scaled / 10_000;
  const bps = scaled / 100;

  if (Math.abs(pct) < 0.0005) {
    return { pctText: '0.00%', bpsText: '0.0 bps', sign: 'flat' };
  }
  const sign: 'pos' | 'neg' = pct > 0 ? 'pos' : 'neg';
  const prefix = sign === 'pos' ? '+' : '';
  return {
    pctText: `${prefix}${pct.toFixed(2)}%`,
    bpsText: `${prefix}${bps.toFixed(1)} bps`,
    sign,
  };
}

export function formatTimestamp(unixSeconds: number): string {
  if (!unixSeconds) return '—';
  const d = new Date(unixSeconds * 1000);
  return d.toLocaleTimeString('en-US', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

const KNOWN_ERROR_MESSAGES: Record<string, string> = {
  UnknownPool: 'Pool is not initialized on this LeashHook instance.',
  UnknownStrategy: 'Selected strategy is not registered on LeashHook.',
  UnknownPosition: 'Position ID does not exist or has already been withdrawn.',
  AlreadyRegistered: 'Strategy is already registered.',
  FeeTooHigh: 'Performance fee exceeds MAX_PERF_FEE_BPS (20%).',
  BadGuardrails: 'Guardrails failed validation (check minWidth >= tickSpacing and bounds).',
  GuardrailViolated: 'Requested range violates tick spacing or width/drift guardrails.',
  TwapDeviationExceeded:
    'Current closed-block tick deviates beyond maxTwapDeviation from telemetry TWAP.',
  RateLimited: 'Daily rebalance move cap (maxMovesPerDay) reached for this position.',
  NothingToDo: 'Strategy declined to move. Position is already at its target range.',
  ZeroLiquidity: 'Available token balances cannot fund non-zero liquidity in that range.',
  Underdeployed: 'Move rejected because deployed liquidity fell below minDeployedBps.',
  NoClosedBlock:
    'No closed-block observation exists yet; wait for the next block after pool initialization.',
  NotOwner: 'Only the position owner wallet can execute this action.',
  BadValue: 'Incorrect native ETH msg.value attached for currency0.',
  OnlySelf: 'Internal auto-rebalance entrypoint can only be invoked by LeashHook itself.',
  NotEnoughHistory:
    'Not enough telemetry observations yet (at least 2 closed-block observations required).',
  BadCandidateCount: 'Backtester requires between 1 and 8 candidate strategies.',
  ComparisonTooLarge:
    'Backtester step limit exceeded (candidates × (window - 1) must be <= 512). Reduce window.',
  InvalidCandidate: 'One of the strategy addresses has no deployed contract bytecode.',
  InvalidStartingPosition:
    'Starting [tickLower, tickUpper] does not satisfy tickSpacing or guardrails width.',
  OnlyPoolManager: 'Callback can only be called by the Uniswap v4 PoolManager.',
  InvalidAmount: 'Swap amount must be positive and within int256 range.',
  TRANSFER_FROM_FAILED:
    'Token transfer failed. Check your token balance and allowance, or mint demo tokens first.',
  TRANSFER_FAILED: 'Token transfer out failed.',
  ETH_TRANSFER_FAILED: 'Native ETH transfer failed.',
  PriceLimitAlreadyExceeded: 'Target tick is on the wrong side of the current pool price.',
  PriceLimitOutOfBounds: 'Target tick exceeds Uniswap v4 price bounds.',
};

/**
 * The known error a message names, or null. Names are tried in the order above and the first one
 * found wins, except that a name found only as part of a longer known name gives way to the longer
 * one: `ETH_TRANSFER_FAILED` contains `TRANSFER_FAILED` and must not be reported as it.
 */
function findKnownErrorName(text: string): string | null {
  let found: string | null = null;
  for (const name of Object.keys(KNOWN_ERROR_MESSAGES)) {
    if (!text.includes(name)) continue;
    if (found === null || name.includes(found)) found = name;
  }
  return found;
}

function formatDecodedErrorName(errorName: string, args?: readonly unknown[]): string {
  const explanation = KNOWN_ERROR_MESSAGES[errorName];
  if (errorName === 'InvalidCandidate' && typeof args?.[0] === 'string') {
    return `${errorName} (${shortAddress(args[0])}): ${explanation}`;
  }
  if (explanation) {
    return `${errorName}: ${explanation}`;
  }
  return `Contract reverted: ${errorName}`;
}

function extractHexErrorData(err: unknown): Hex | null {
  if (!err || typeof err !== 'object') return null;
  const candidate = err as { data?: unknown; cause?: unknown; raw?: unknown };
  if (typeof candidate.raw === 'string' && isHex(candidate.raw) && candidate.raw.length >= 10) {
    return candidate.raw;
  }
  if (typeof candidate.data === 'string' && isHex(candidate.data) && candidate.data.length >= 10) {
    return candidate.data;
  }
  if (candidate.data && typeof candidate.data === 'object') {
    const nested = candidate.data as { data?: unknown };
    if (typeof nested.data === 'string' && isHex(nested.data) && nested.data.length >= 10) {
      return nested.data;
    }
  }
  return null;
}

export function decodeContractError(err: unknown): string {
  if (!err) return 'Unknown error';

  // Detect user wallet rejection cleanly before parsing revert details.
  if (err instanceof BaseError) {
    const rejected = err.walk((e) => {
      if (!e || typeof e !== 'object') return false;
      const obj = e as { name?: string; code?: number };
      return obj.name === 'UserRejectedRequestError' || obj.code === 4001;
    });
    if (rejected) {
      return 'Transaction cancelled in wallet.';
    }

    const revertErr = err.walk(
      (e) => e instanceof ContractFunctionRevertedError,
    ) as ContractFunctionRevertedError | null;
    const errorName = revertErr?.data?.errorName;
    if (errorName) {
      return formatDecodedErrorName(errorName, revertErr?.data?.args);
    }

    // Attempt ABI decoding from any raw 4-byte error payload in the error chain.
    let rawHex: Hex | null = null;
    err.walk((e) => {
      const found = extractHexErrorData(e);
      if (found) {
        rawHex = found;
        return true;
      }
      return false;
    });
    if (rawHex) {
      try {
        const decoded = decodeErrorResult({
          abi: COMBINED_ERROR_ABI,
          data: rawHex,
        });
        return formatDecodedErrorName(decoded.errorName, decoded.args);
      } catch {
        // Fall through to message inspection.
      }
    }

    const messageText = `${err.shortMessage ?? ''} ${err.details ?? ''} ${err.message ?? ''}`;
    const namedInMessage = findKnownErrorName(messageText);
    if (namedInMessage) return `${namedInMessage}: ${KNOWN_ERROR_MESSAGES[namedInMessage]}`;

    if (
      err.name === 'HttpRequestError' ||
      messageText.includes('Failed to fetch') ||
      messageText.includes('ECONNREFUSED')
    ) {
      return 'RPC endpoint unreachable. Check that your Anvil node is running, or check RPC / Addresses.';
    }

    if (err.shortMessage) return err.shortMessage;
  }

  if (err instanceof Error) {
    const code = (err as { code?: number }).code;
    if (code === 4001 || err.message.toLowerCase().includes('user rejected')) {
      return 'Transaction cancelled in wallet.';
    }
    if (err.message.includes('Failed to fetch') || err.message.includes('ECONNREFUSED')) {
      return 'RPC endpoint unreachable. Check that your Anvil node is running, or check RPC / Addresses.';
    }
    const namedInMessage = findKnownErrorName(err.message);
    if (namedInMessage) return `${namedInMessage}: ${KNOWN_ERROR_MESSAGES[namedInMessage]}`;
    return err.message;
  }

  return String(err);
}

/** Explorer URL of a transaction, or null when the network has no explorer (Local Anvil). */
export function explorerTxUrl(
  explorerUrl: string | undefined,
  hash: string | undefined,
): string | null {
  const base = explorerUrl?.trim().replace(/\/+$/, '');
  if (!base || !hash) return null;
  return `${base}/tx/${hash}`;
}
