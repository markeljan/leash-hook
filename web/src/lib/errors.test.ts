import { ChainMismatchError, HttpRequestError, UserRejectedRequestError } from 'viem';
import { describe, expect, test } from 'vitest';
import { unichainSepoliaChain } from './chains';
import {
  describeError,
  describeErrorMessage,
  type PlainError,
  plainErrorSentence,
  REJECTED_ERROR,
  TransactionRevertedError,
} from './errors';

const HASH = `0x${'ab'.repeat(32)}` as const;

/** Every contract error the old UI explained (lib/format.ts KNOWN_ERROR_MESSAGES). */
const KNOWN_NAMES = [
  'UnknownPool',
  'UnknownStrategy',
  'UnknownPosition',
  'AlreadyRegistered',
  'FeeTooHigh',
  'BadGuardrails',
  'GuardrailViolated',
  'TwapDeviationExceeded',
  'RateLimited',
  'NothingToDo',
  'ZeroLiquidity',
  'Underdeployed',
  'NoClosedBlock',
  'NotOwner',
  'BadValue',
  'OnlySelf',
  'NotEnoughHistory',
  'BadCandidateCount',
  'ComparisonTooLarge',
  'InvalidCandidate',
  'InvalidStartingPosition',
  'OnlyPoolManager',
  'InvalidAmount',
  'TRANSFER_FROM_FAILED',
  'TRANSFER_FAILED',
  'ETH_TRANSFER_FAILED',
  'PriceLimitAlreadyExceeded',
  'PriceLimitOutOfBounds',
];

describe('the user said no', () => {
  const expected: PlainError = {
    kind: 'rejected',
    title: 'You cancelled in your wallet.',
    detail: 'Nothing was sent.',
    code: null,
    raw: 'Transaction cancelled in wallet.',
  };

  test('every shape of rejection the old UI recognised', () => {
    expect(REJECTED_ERROR).toEqual(expected);
    expect(describeError(new UserRejectedRequestError(new Error('x') as never))).toEqual(expected);
    expect(describeError(Object.assign(new Error('denied'), { code: 4001 }))).toEqual(expected);
    expect(describeError(new Error('User rejected the request'))).toEqual(expected);
    expect(describeErrorMessage('Transaction cancelled in wallet.')).toEqual(expected);
  });
});

describe('contract errors', () => {
  test('every known name has plain words and keeps its name for the mono line', () => {
    for (const name of KNOWN_NAMES) {
      // Built the way `decodeContractError` builds it: "<Name>: <explanation>".
      const raw = `${name}: explanation`;
      const plain = describeErrorMessage(raw);
      expect(plain.kind, name).toBe('contract');
      expect(plain.code, name).toBe(name);
      expect(plain.raw, name).toBe(raw);
      expect(plain.title.length, name).toBeGreaterThan(0);
      // Plain words, not the contract's: the name never appears in the lead.
      expect(plain.title.includes(name), name).toBe(false);
    }
  });

  test('a revert message that only carries the name is recognised through decodeContractError', () => {
    for (const name of KNOWN_NAMES) {
      const plain = describeError(new Error(`execution reverted: ${name}`));
      expect(plain.kind, name).toBe('contract');
      expect(plain.code, name).toBe(name);
    }
  });

  test('ETH_TRANSFER_FAILED is not mistaken for the TRANSFER_FAILED it contains', () => {
    // The old message search tried the shorter name first and reported the wrong error.
    expect(describeError(new Error('execution reverted: ETH_TRANSFER_FAILED'))).toMatchObject({
      kind: 'contract',
      title: 'The ETH could not be sent.',
      code: 'ETH_TRANSFER_FAILED',
      raw: 'ETH_TRANSFER_FAILED: Native ETH transfer failed.',
    });
    // The mirrored case: a plain TRANSFER_FAILED still decodes as before.
    expect(describeError(new Error('execution reverted: TRANSFER_FAILED'))).toMatchObject({
      kind: 'contract',
      title: 'The tokens could not be sent back.',
      code: 'TRANSFER_FAILED',
      raw: 'TRANSFER_FAILED: Token transfer out failed.',
    });
    // And the third transfer error shares no substring with the other two.
    expect(describeError(new Error('execution reverted: TRANSFER_FROM_FAILED')).code).toBe(
      'TRANSFER_FROM_FAILED',
    );
  });

  test('the four the design words itself', () => {
    expect(describeError(new Error('RateLimited'))).toMatchObject({
      title: 'Daily move limit reached.',
      detail:
        'The count resets at 00:00 UTC. A position set to 0 moves a day stays paused until that limit is raised.',
      code: 'RateLimited',
    });
    expect(describeError(new Error('TwapDeviationExceeded'))).toMatchObject({
      title: 'Price is too far from its average.',
      detail: 'The move waits until the spike settles.',
    });
    expect(describeError(new Error('NoClosedBlock'))).toMatchObject({
      title: 'No closed block to read yet.',
      detail: 'Swap once more, then try again.',
    });
    expect(describeError(new Error('NothingToDo'))).toMatchObject({
      title: 'Nothing to do.',
      detail: 'The strategy is happy with the current range.',
    });
  });

  test('InvalidCandidate with its address', () => {
    const raw =
      'InvalidCandidate (0x1F5F…ed54): One of the strategy addresses has no deployed contract bytecode.';
    expect(describeErrorMessage(raw)).toMatchObject({ kind: 'contract', code: 'InvalidCandidate' });
  });

  test('a revert the UI has no words for still shows its name', () => {
    expect(describeErrorMessage('Contract reverted: HookNotImplemented')).toEqual({
      kind: 'contract',
      title: 'The contract refused that.',
      detail: 'Nothing changed.',
      code: 'HookNotImplemented',
      raw: 'Contract reverted: HookNotImplemented',
    });
  });
});

describe('everything else', () => {
  test('the node did not answer', () => {
    const expected = {
      kind: 'network',
      title: 'Cannot reach the network.',
      detail: 'The node did not answer. Try again, or use another node in Network settings.',
      code: null,
    };
    expect(describeError(new TypeError('Failed to fetch'))).toMatchObject(expected);
    expect(
      describeError(new HttpRequestError({ url: 'https://node.invalid', status: 429 })),
    ).toMatchObject(expected);
  });

  test('the wallet is on another chain when the write is sent', () => {
    const plain = describeError(
      new ChainMismatchError({ chain: unichainSepoliaChain, currentChainId: 1 }),
    );
    expect(plain).toMatchObject({
      kind: 'wrong-network',
      title: 'Your wallet is on another network.',
      detail: 'Nothing was sent. Switch your wallet, then try again.',
    });
    expect(plain.raw).toBe(
      'The current chain of the wallet (id: 1) does not match the target chain for the transaction (id: 1301 – Unichain Sepolia).',
    );
  });

  test('a mined transaction that reverted', () => {
    const err = new TransactionRevertedError(HASH);
    expect(err.hash).toBe(HASH);
    expect(err.name).toBe('TransactionRevertedError');
    expect(describeError(err)).toEqual({
      kind: 'reverted',
      title: 'The transaction was reverted on-chain.',
      detail: 'Nothing changed. A rule stopped it or it ran out of gas. You can try again.',
      code: null,
      raw: 'The transaction was mined but reverted.',
    });
  });

  test('anything unknown keeps its own sentence as the detail', () => {
    expect(describeError(new Error('something odd'))).toEqual({
      kind: 'other',
      title: 'That did not work.',
      detail: 'something odd',
      code: null,
      raw: 'something odd',
    });
    expect(describeError(null).detail).toBe('Unknown error');
    expect(describeError('boom').detail).toBe('boom');
    // A sentence that merely starts with a word and a colon is not a contract error.
    expect(describeErrorMessage('Error: socket hang up').kind).toBe('other');
  });

  test('a PlainError passes through untouched', () => {
    const plain: PlainError = { kind: 'busy', title: 'Busy.', detail: null, code: null, raw: 'x' };
    expect(describeError(plain)).toBe(plain);
  });

  test('one sentence for a toast or a live region', () => {
    expect(plainErrorSentence(REJECTED_ERROR)).toBe(
      'You cancelled in your wallet. Nothing was sent.',
    );
    expect(plainErrorSentence({ ...REJECTED_ERROR, detail: null })).toBe(
      'You cancelled in your wallet.',
    );
  });
});
