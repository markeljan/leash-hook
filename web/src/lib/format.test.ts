import {
  type Abi,
  BaseError,
  ChainMismatchError,
  ContractFunctionExecutionError,
  ContractFunctionRevertedError,
  encodeErrorResult,
  HttpRequestError,
  parseUnits,
  UserRejectedRequestError,
  zeroAddress,
} from 'viem';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { backtesterAbi, demoPoolRouterAbi, leashHookAbi } from '../generated/abis';
import { unichainSepoliaChain } from './chains';
import {
  computeValueDelta,
  decodeContractError,
  explorerAddressUrl,
  formatBpsPercent,
  formatTick,
  formatTimestamp,
  formatTokenAmount,
  isNonZeroAddress,
  isNonZeroBytes32,
  shortAddress,
  tickToPrice,
} from './format';

// Golden vectors captured by running these helpers as shipped in the legacy UI (viem 2.58.8,
// Node 26). They pin the exact output the UI port must preserve.

const HOOK = '0xEA3ef1025c43d025d7A151F09a17d563fb025040';
const ZERO_BYTES32 = `0x${'0'.repeat(64)}`;
const units = (value: string) => parseUnits(value, 18);

describe('isNonZeroAddress / isNonZeroBytes32', () => {
  test('reject missing and zero values', () => {
    expect(isNonZeroAddress(undefined)).toBe(false);
    expect(isNonZeroAddress('')).toBe(false);
    expect(isNonZeroAddress(zeroAddress)).toBe(false);
    expect(isNonZeroAddress(HOOK)).toBe(true);

    expect(isNonZeroBytes32(undefined)).toBe(false);
    expect(isNonZeroBytes32('')).toBe(false);
    expect(isNonZeroBytes32(ZERO_BYTES32)).toBe(false);
    expect(isNonZeroBytes32(`0x${'0'.repeat(63)}1`)).toBe(true);
  });
});

describe('shortAddress', () => {
  test('keeps the 0x prefix plus four characters on each side', () => {
    expect(shortAddress(HOOK)).toBe('0xEA3e…5040');
  });

  test('leaves short strings alone', () => {
    expect(shortAddress('0x1234')).toBe('0x1234');
  });
});

describe('explorerAddressUrl', () => {
  test('trims trailing slashes from the explorer base', () => {
    expect(explorerAddressUrl('https://sepolia.uniscan.xyz/', HOOK)).toBe(
      `https://sepolia.uniscan.xyz/address/${HOOK}`,
    );
  });

  test('is null without an explorer or a real address', () => {
    expect(explorerAddressUrl('', HOOK)).toBeNull();
    expect(explorerAddressUrl(undefined, HOOK)).toBeNull();
    expect(explorerAddressUrl('https://sepolia.uniscan.xyz', zeroAddress)).toBeNull();
    expect(explorerAddressUrl('https://sepolia.uniscan.xyz', undefined)).toBeNull();
  });
});

describe('formatTick', () => {
  test.each([
    [-120, '-120'],
    [0, '0'],
    [120, '+120'],
  ])('formatTick(%i) -> %s', (tick, expected) => {
    expect(formatTick(tick)).toBe(expected);
  });
});

describe('tickToPrice', () => {
  test('tickToPrice is 1.0001^tick', () => {
    expect(tickToPrice(0)).toBe(1);
    expect(tickToPrice(1)).toBe(1.0001);
    expect(tickToPrice(-1)).toBeCloseTo(1 / 1.0001, 15);
  });
});

describe('formatTokenAmount', () => {
  test.each([
    [0n, 18, 4, '0'],
    [1n, 18, 4, '<0.0001'],
    [99_999_999_999_999n, 18, 4, '<0.0001'],
    [100_000_000_000_000n, 18, 4, '0.0001'],
    [1_000_000_000_000_000_000n, 18, 4, '1'],
    [1_000_000_000_000_000_000_000n, 18, 2, '1,000'],
    [1_234_567_000_000_000_000_000n, 18, 2, '1,234.57'],
    [1_234_567_890_123_456_789_012n, 18, 4, '1,234.5679'],
    [5_000_000_000_000_000n, 18, 2, '<0.01'],
    [10_000_000_000_000n, 18, 5, '0.00001'],
    [1_000_000_000_000n, 18, 5, '<0.00001'],
    [1_000_000_000_000n, 18, 6, '0.000001'],
    [100_000_000_000n, 18, 6, '<0.000001'],
    [20_000_000_000_000_000_003n, 18, 4, '20'],
  ])('formatTokenAmount(%s, %i, %i) -> %s', (value, decimals, maxFractionDigits, expected) => {
    expect(formatTokenAmount(value, decimals, maxFractionDigits)).toBe(expected);
  });

  test('defaults to 18 decimals and 4 fraction digits', () => {
    expect(formatTokenAmount(units('1234.56789'))).toBe('1,234.5679');
  });
});

describe('formatBpsPercent', () => {
  test.each([
    [0, '0%'],
    [50, '0.50%'],
    [100, '1%'],
    [1000, '10%'],
    [1250, '12.50%'],
    [2000, '20%'],
    [5000, '50%'],
    [5500, '55%'],
    [9500, '95%'],
    [10_000, '100%'],
  ])('formatBpsPercent(%i) -> %s', (bps, expected) => {
    expect(formatBpsPercent(bps)).toBe(expected);
  });
});

describe('computeValueDelta', () => {
  const BENCH = units('20');

  test('a zero benchmark is flat and has no decimal in the bps text', () => {
    expect(computeValueDelta(0n, 0n)).toEqual({ pctText: '0.00%', bpsText: '0 bps', sign: 'flat' });
    expect(computeValueDelta(5n, 0n)).toEqual({ pctText: '0.00%', bpsText: '0 bps', sign: 'flat' });
  });

  test.each([
    ['equal', BENCH],
    ['4 wei above', BENCH + 4n],
    ['0.045 bps above (truncates below the 0.05 bps threshold)', units('20.00009')],
  ])('%s is flat', (_label, actual) => {
    expect(computeValueDelta(actual, BENCH)).toEqual({
      pctText: '0.00%',
      bpsText: '0.0 bps',
      sign: 'flat',
    });
  });

  test.each([
    [units('20.05'), '+0.25%', '+25.0 bps', 'pos'],
    [units('19.9'), '-0.50%', '-50.0 bps', 'neg'],
    [units('20.0001'), '+0.00%', '+0.1 bps', 'pos'],
    [units('19.9999'), '-0.00%', '-0.1 bps', 'neg'],
    [units('30'), '+50.00%', '+5000.0 bps', 'pos'],
    [0n, '-100.00%', '-10000.0 bps', 'neg'],
  ])('actual %s vs 20e18 -> %s / %s', (actual, pctText, bpsText, sign) => {
    expect(computeValueDelta(actual, BENCH)).toEqual({ pctText, bpsText, sign });
  });
});

describe('formatTimestamp', () => {
  // The helper renders in the viewer's local zone, so pin one for the golden value.
  beforeAll(() => {
    vi.stubEnv('TZ', 'America/New_York');
  });
  afterAll(() => {
    vi.unstubAllEnvs();
  });

  test('a zero timestamp renders as an em dash', () => {
    expect(formatTimestamp(0)).toBe('—');
  });

  test('renders 24-hour local wall-clock time', () => {
    expect(formatTimestamp(1_764_770_000)).toBe('08:53:20');
  });
});

describe('decodeContractError', () => {
  // The error viem throws when a simulated or estimated call reverts with a custom error.
  function revertWith(abi: Abi, errorName: string, errorArgs?: readonly unknown[]) {
    const data = encodeErrorResult({ abi, errorName, args: errorArgs });
    const cause = new ContractFunctionRevertedError({ abi, data, functionName: 'poke' });
    return new ContractFunctionExecutionError(cause, { abi, functionName: 'poke', args: [1n] });
  }

  test.each([
    ['UnknownPool', 'Pool is not initialized on this LeashHook instance.'],
    ['UnknownStrategy', 'Selected strategy is not registered on LeashHook.'],
    ['UnknownPosition', 'Position ID does not exist or has already been withdrawn.'],
    ['AlreadyRegistered', 'Strategy is already registered.'],
    ['FeeTooHigh', 'Performance fee exceeds MAX_PERF_FEE_BPS (20%).'],
    ['BadGuardrails', 'Guardrails failed validation (check minWidth >= tickSpacing and bounds).'],
    ['GuardrailViolated', 'Requested range violates tick spacing or width/drift guardrails.'],
    [
      'TwapDeviationExceeded',
      'Current closed-block tick deviates beyond maxTwapDeviation from telemetry TWAP.',
    ],
    ['RateLimited', 'Daily rebalance move cap (maxMovesPerDay) reached for this position.'],
    ['NothingToDo', 'Strategy declined to move. Position is already at its target range.'],
    ['ZeroLiquidity', 'Available token balances cannot fund non-zero liquidity in that range.'],
    ['Underdeployed', 'Move rejected because deployed liquidity fell below minDeployedBps.'],
    [
      'NoClosedBlock',
      'No closed-block observation exists yet; wait for the next block after pool initialization.',
    ],
    ['NotOwner', 'Only the position owner wallet can execute this action.'],
    ['BadValue', 'Incorrect native ETH msg.value attached for currency0.'],
    ['OnlySelf', 'Internal auto-rebalance entrypoint can only be invoked by LeashHook itself.'],
  ])('LeashHook.%s', (errorName, explanation) => {
    expect(decodeContractError(revertWith(leashHookAbi, errorName))).toBe(
      `${errorName}: ${explanation}`,
    );
  });

  test.each([
    [
      'NotEnoughHistory',
      'Not enough telemetry observations yet (at least 2 closed-block observations required).',
    ],
    ['BadCandidateCount', 'Backtester requires between 1 and 8 candidate strategies.'],
    [
      'ComparisonTooLarge',
      'Backtester step limit exceeded (candidates × (window - 1) must be <= 512). Reduce window.',
    ],
    [
      'InvalidStartingPosition',
      'Starting [tickLower, tickUpper] does not satisfy tickSpacing or guardrails width.',
    ],
  ])('Backtester.%s', (errorName, explanation) => {
    expect(decodeContractError(revertWith(backtesterAbi, errorName))).toBe(
      `${errorName}: ${explanation}`,
    );
  });

  test('Backtester.InvalidCandidate names the offending strategy', () => {
    const candidate = '0x1F5F020AB5ac2DE55e568cc992d0Cd356607ed54';
    expect(decodeContractError(revertWith(backtesterAbi, 'InvalidCandidate', [candidate]))).toBe(
      'InvalidCandidate (0x1F5F…ed54): One of the strategy addresses has no deployed contract bytecode.',
    );
  });

  test.each([
    ['OnlyPoolManager', 'Callback can only be called by the Uniswap v4 PoolManager.'],
    ['InvalidAmount', 'Swap amount must be positive and within int256 range.'],
  ])('DemoPoolRouter.%s', (errorName, explanation) => {
    expect(decodeContractError(revertWith(demoPoolRouterAbi, errorName))).toBe(
      `${errorName}: ${explanation}`,
    );
  });

  test.each(['HookNotImplemented', 'NotPoolManager'])(
    'LeashHook.%s has no explanation and falls back to the raw name',
    (errorName) => {
      expect(decodeContractError(revertWith(leashHookAbi, errorName))).toBe(
        `Contract reverted: ${errorName}`,
      );
    },
  );

  test('wallet rejections', () => {
    const cancelled = 'Transaction cancelled in wallet.';
    expect(
      decodeContractError(new UserRejectedRequestError(new Error('User rejected the request.'))),
    ).toBe(cancelled);
    expect(decodeContractError(Object.assign(new Error('nope'), { code: 4001 }))).toBe(cancelled);
    expect(decodeContractError(new Error('User rejected the request'))).toBe(cancelled);
  });

  test('unreachable RPC', () => {
    const unreachable =
      'RPC endpoint unreachable. Check that your Anvil node is running, or check RPC / Addresses.';
    expect(
      decodeContractError(
        new HttpRequestError({ url: 'http://127.0.0.1:8545', details: 'fetch failed' }),
      ),
    ).toBe(unreachable);
    expect(decodeContractError(new TypeError('Failed to fetch'))).toBe(unreachable);
  });

  test('other viem errors surface their short message', () => {
    expect(
      decodeContractError(
        new ChainMismatchError({ chain: unichainSepoliaChain, currentChainId: 1 }),
      ),
    ).toBe(
      'The current chain of the wallet (id: 1) does not match the target chain for the transaction (id: 1301 – Unichain Sepolia).',
    );
  });

  test('decodes a raw selector carried on the cause', () => {
    const cause = Object.assign(new Error('rpc'), {
      data: encodeErrorResult({ abi: leashHookAbi, errorName: 'NothingToDo' }),
    });
    expect(decodeContractError(new BaseError('execution reverted', { cause }))).toBe(
      'NothingToDo: Strategy declined to move. Position is already at its target range.',
    );
  });

  test('recognises a known name inside the message text', () => {
    expect(decodeContractError(new BaseError('execution reverted: TRANSFER_FROM_FAILED'))).toBe(
      'TRANSFER_FROM_FAILED: Token transfer failed. Check your token balance and allowance, or mint demo tokens first.',
    );
    expect(decodeContractError(new Error('reverted with PriceLimitAlreadyExceeded(1,2)'))).toBe(
      'PriceLimitAlreadyExceeded: Target tick is on the wrong side of the current pool price.',
    );
  });

  test('a name that contains another known name is reported as itself', () => {
    const eth = 'ETH_TRANSFER_FAILED: Native ETH transfer failed.';
    const plain = 'TRANSFER_FAILED: Token transfer out failed.';
    // Through viem's error (the first message search) and through a plain Error (the second).
    expect(decodeContractError(new BaseError('execution reverted: ETH_TRANSFER_FAILED'))).toBe(eth);
    expect(decodeContractError(new Error('execution reverted: ETH_TRANSFER_FAILED'))).toBe(eth);
    expect(decodeContractError(new BaseError('execution reverted: TRANSFER_FAILED'))).toBe(plain);
    expect(decodeContractError(new Error('execution reverted: TRANSFER_FAILED'))).toBe(plain);
  });

  test('everything else passes through', () => {
    expect(decodeContractError(new Error('something odd'))).toBe('something odd');
    expect(decodeContractError(null)).toBe('Unknown error');
    expect(decodeContractError(undefined)).toBe('Unknown error');
    expect(decodeContractError('boom')).toBe('boom');
  });
});
