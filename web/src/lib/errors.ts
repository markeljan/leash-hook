import { decodeContractError } from './format';

/**
 * Plain-words errors. `decodeContractError` (lib/format.ts) stays the one place that reads a
 * thrown error; this file turns its sentence into what the design shows: a short lead in plain
 * language, one line that names the way out, and the contract term in mono underneath.
 */

export type PlainErrorKind =
  /** The user dismissed the wallet prompt. Nothing was sent. */
  | 'rejected'
  /** A named contract error (see `code`). */
  | 'contract'
  /** The node did not answer. */
  | 'network'
  /** The wallet is on another chain than the app. */
  | 'wrong-network'
  /** No wallet is connected. */
  | 'not-connected'
  /** The selected network has no contracts. */
  | 'not-ready'
  /** The transaction was mined and reverted. */
  | 'reverted'
  /** Another transaction of the same group is still running. */
  | 'busy'
  | 'other';

export interface PlainError {
  kind: PlainErrorKind;
  /** The lead sentence, in plain words: "Daily move limit reached." */
  title: string;
  /** What happens next or how to get out, or null. */
  detail: string | null;
  /** The contract error name for the mono line ("RateLimited"), or null. */
  code: string | null;
  /** The sentence `decodeContractError` gave (the old UI's wording). For logs and tests. */
  raw: string;
}

interface PlainCopy {
  title: string;
  detail: string | null;
}

/** Wording for every contract error the old UI knew. The first four are the design's own. */
const CONTRACT_COPY: Record<string, PlainCopy> = {
  RateLimited: {
    title: 'Daily move limit reached.',
    detail:
      'The count resets at 00:00 UTC. A position set to 0 moves a day stays paused until that limit is raised.',
  },
  TwapDeviationExceeded: {
    title: 'Price is too far from its average.',
    detail: 'The move waits until the spike settles.',
  },
  NoClosedBlock: {
    title: 'No closed block to read yet.',
    detail: 'Swap once more, then try again.',
  },
  NothingToDo: {
    title: 'Nothing to do.',
    detail: 'The strategy is happy with the current range.',
  },
  UnknownPool: {
    title: 'This pool is not set up on Leash.',
    detail: 'Check the network and the contract addresses in Network settings.',
  },
  UnknownStrategy: {
    title: 'That strategy is not registered.',
    detail: 'Pick one of the listed strategies.',
  },
  UnknownPosition: {
    title: 'That position does not exist.',
    detail: 'It may have been withdrawn already.',
  },
  AlreadyRegistered: { title: 'That strategy is already registered.', detail: null },
  FeeTooHigh: {
    title: 'That fee is too high.',
    detail: 'A strategy can charge at most 20%.',
  },
  BadGuardrails: {
    title: 'Those limits do not fit together.',
    detail:
      'The narrowest range must be at least one tick spacing and no wider than the widest range.',
  },
  GuardrailViolated: {
    title: 'That range breaks your limits.',
    detail: 'It has to line up with the tick spacing and stay inside your width and drift limits.',
  },
  ZeroLiquidity: {
    title: 'Those amounts cannot fund that range.',
    detail: 'Change the amounts or the range, then try again.',
  },
  Underdeployed: {
    title: 'Too little would stay at work.',
    detail: 'The move would leave less of your position deployed than your minimum allows.',
  },
  NotOwner: {
    title: 'Only the owner can do that.',
    detail: 'Connect the wallet that opened this position.',
  },
  BadValue: {
    title: 'The ETH sent does not match the amount.',
    detail: 'Nothing was taken. Try again.',
  },
  OnlySelf: { title: 'That action is internal to Leash.', detail: null },
  NotEnoughHistory: {
    title: 'Not enough price history yet.',
    detail: 'The pool needs two closed blocks with a trade. Swap once more, then try again.',
  },
  BadCandidateCount: {
    title: 'Pick between 1 and 8 strategies to compare.',
    detail: null,
  },
  ComparisonTooLarge: {
    title: 'That replay is too long.',
    detail: 'Shorten the history window, then try again.',
  },
  InvalidCandidate: {
    title: 'One of the strategies is not deployed.',
    detail: 'Check the strategy addresses in Network settings.',
  },
  InvalidStartingPosition: {
    title: 'That starting range is not allowed.',
    detail: 'It has to line up with the tick spacing and fit inside your width limits.',
  },
  OnlyPoolManager: { title: 'That action is internal to Uniswap.', detail: null },
  InvalidAmount: {
    title: 'That swap amount is not valid.',
    detail: 'Enter an amount above zero.',
  },
  TRANSFER_FROM_FAILED: {
    title: 'The tokens could not be moved.',
    detail: 'Check your balance, or get demo tokens first.',
  },
  TRANSFER_FAILED: { title: 'The tokens could not be sent back.', detail: null },
  ETH_TRANSFER_FAILED: { title: 'The ETH could not be sent.', detail: null },
  PriceLimitAlreadyExceeded: {
    title: 'The price is already past that target.',
    detail: 'Pick a target on the other side of the current price.',
  },
  PriceLimitOutOfBounds: {
    title: 'That target is outside the prices Uniswap allows.',
    detail: null,
  },
};

/** The sentence `decodeContractError` returns when the user dismisses the wallet prompt. */
const LEGACY_REJECTED = 'Transaction cancelled in wallet.';
const LEGACY_RPC_PREFIX = 'RPC endpoint unreachable';
const LEGACY_UNKNOWN_REVERT = /^Contract reverted: (.+)$/;
/** "Name: explanation" and "InvalidCandidate (0x1234…abcd): explanation". */
const LEGACY_NAMED = /^([A-Za-z_][A-Za-z0-9_]*)(?: \([^)]*\))?: /;

export const REJECTED_ERROR: PlainError = {
  kind: 'rejected',
  title: 'You cancelled in your wallet.',
  detail: 'Nothing was sent.',
  code: null,
  raw: LEGACY_REJECTED,
};

function isPlainError(value: unknown): value is PlainError {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<PlainError>;
  return (
    typeof candidate.kind === 'string' &&
    typeof candidate.title === 'string' &&
    typeof candidate.raw === 'string'
  );
}

/** Thrown by the transaction runner when a mined transaction has status "reverted". */
export class TransactionRevertedError extends Error {
  override readonly name = 'TransactionRevertedError';
  readonly hash: `0x${string}`;

  constructor(hash: `0x${string}`) {
    super('The transaction was mined but reverted.');
    this.hash = hash;
  }
}

/** Plain words for a sentence that `decodeContractError` produced. */
export function describeErrorMessage(raw: string): PlainError {
  if (raw === LEGACY_REJECTED) return REJECTED_ERROR;

  const named = LEGACY_NAMED.exec(raw);
  const name = named?.[1];
  const copy = name ? CONTRACT_COPY[name] : undefined;
  if (name && copy) {
    return { kind: 'contract', title: copy.title, detail: copy.detail, code: name, raw };
  }

  const unknownRevert = LEGACY_UNKNOWN_REVERT.exec(raw);
  if (unknownRevert?.[1]) {
    return {
      kind: 'contract',
      title: 'The contract refused that.',
      detail: 'Nothing changed.',
      code: unknownRevert[1],
      raw,
    };
  }

  if (raw.startsWith(LEGACY_RPC_PREFIX)) {
    return {
      kind: 'network',
      title: 'Cannot reach the network.',
      detail: 'The node did not answer. Try again, or use another node in Network settings.',
      code: null,
      raw,
    };
  }

  if (raw.includes('does not match the target chain')) {
    return {
      kind: 'wrong-network',
      title: 'Your wallet is on another network.',
      detail: 'Nothing was sent. Switch your wallet, then try again.',
      code: null,
      raw,
    };
  }

  return { kind: 'other', title: 'That did not work.', detail: raw, code: null, raw };
}

/**
 * Turn anything thrown (a viem error, a wallet error, a plain Error, a PlainError) into plain
 * words. Uses `decodeContractError`, so every case the old UI recognised is still recognised.
 */
export function describeError(err: unknown): PlainError {
  if (isPlainError(err)) return err;
  if (err instanceof TransactionRevertedError) {
    return {
      kind: 'reverted',
      title: 'The transaction was reverted on-chain.',
      detail: 'Nothing changed. A rule stopped it or it ran out of gas. You can try again.',
      code: null,
      raw: err.message,
    };
  }
  return describeErrorMessage(decodeContractError(err));
}

/** One sentence for a toast or a status line: the lead plus the detail. */
export function plainErrorSentence(error: PlainError): string {
  return error.detail ? `${error.title} ${error.detail}` : error.title;
}
