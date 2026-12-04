import { maxInt256, parseUnits, zeroAddress } from 'viem';
import { describe, expect, test } from 'vitest';
import { DEPLOYMENTS, type DeploymentManifest } from '../../generated/deployments';
import {
  alreadyAtTickMessage,
  checkSwap,
  DEFAULT_MAX_IN_TEXT,
  DEFAULT_SWAP_FORM,
  DEFAULT_TARGET_TICK,
  FAUCET_AMOUNT,
  faucetCopyOf,
  faucetTokensOf,
  isPushDown,
  isRouterAvailable,
  isValidTargetTick,
  MAX_IN_MESSAGE,
  PRESET_TICKS,
  parseMaxAmountIn,
  presetDirectionOf,
  priceNowOf,
  ROUTER_MISSING_MESSAGE,
  spendTokenOf,
  TARGET_RANGE_MESSAGE,
  targetTickOf,
  toolsStatusOf,
} from './model';

const MANIFEST = DEPLOYMENTS[1301];
const { currency0, currency1, token0Symbol, token1Symbol } = MANIFEST.demoPool;

function withPool(pool: Partial<DeploymentManifest['demoPool']>): DeploymentManifest {
  return { ...MANIFEST, demoPool: { ...MANIFEST.demoPool, ...pool } };
}

describe('defaults (the old panel)', () => {
  test('quick targets, default target and default ceiling', () => {
    expect([...PRESET_TICKS]).toEqual([-310, -130, 0, 130, 310]);
    expect(DEFAULT_TARGET_TICK).toBe(310);
    expect(DEFAULT_MAX_IN_TEXT).toBe('500000');
    expect(DEFAULT_SWAP_FORM).toEqual({ targetText: '310', maxInText: '500000' });
  });

  test('the faucet mints 1,000 tokens with 18 decimals', () => {
    expect(FAUCET_AMOUNT).toBe(1000000000000000000000n);
  });
});

describe('availability', () => {
  test('swaps need contracts and a router address', () => {
    expect(isRouterAvailable(true, MANIFEST)).toBe(true);
    expect(isRouterAvailable(false, MANIFEST)).toBe(false);
    expect(isRouterAvailable(true, { ...MANIFEST, swapRouter: zeroAddress })).toBe(false);
  });

  test('the tools are for deployed test networks', () => {
    expect(toolsStatusOf(false, true)).toBe('not-deployed');
    expect(toolsStatusOf(false, false)).toBe('not-deployed');
    expect(toolsStatusOf(true, false)).toBe('not-testnet');
    expect(toolsStatusOf(true, true)).toBe('ready');
  });
});

describe('the "Price now" chip', () => {
  test('loading, unreachable, no price yet, live', () => {
    expect(priceNowOf({ data: undefined, isError: false })).toEqual({ kind: 'loading' });
    expect(priceNowOf({ data: undefined, isError: true })).toEqual({ kind: 'unreachable' });
    expect(priceNowOf({ data: { latestTick: null }, isError: false })).toEqual({ kind: 'empty' });
    expect(priceNowOf({ data: { latestTick: -60 }, isError: false })).toEqual({
      kind: 'live',
      tick: -60,
    });
  });

  test('a failed refresh keeps the cached price', () => {
    expect(priceNowOf({ data: { latestTick: 60 }, isError: true })).toEqual({
      kind: 'live',
      tick: 60,
    });
  });
});

describe('target tick', () => {
  test('reads the typed text; blank is not a tick', () => {
    expect(targetTickOf('310')).toBe(310);
    expect(targetTickOf(' -130 ')).toBe(-130);
    expect(targetTickOf('1.5')).toBe(1.5);
    expect(Number.isNaN(targetTickOf(''))).toBe(true);
    expect(Number.isNaN(targetTickOf('  '))).toBe(true);
    expect(Number.isNaN(targetTickOf('abc'))).toBe(true);
  });

  test('an integer between -887272 and 887272', () => {
    expect(isValidTargetTick(0)).toBe(true);
    expect(isValidTargetTick(-887272)).toBe(true);
    expect(isValidTargetTick(887272)).toBe(true);
    expect(isValidTargetTick(-887273)).toBe(false);
    expect(isValidTargetTick(887273)).toBe(false);
    expect(isValidTargetTick(1.5)).toBe(false);
    expect(isValidTargetTick(Number.NaN)).toBe(false);
  });
});

describe('direction and the spend token', () => {
  test('down when the target is below the last recorded tick', () => {
    expect(isPushDown(0, 60)).toBe(true);
    expect(isPushDown(130, 60)).toBe(false);
    expect(isPushDown(60, 60)).toBe(false);
  });

  test('with no recorded tick the sign of the target decides', () => {
    expect(isPushDown(-130, null)).toBe(true);
    expect(isPushDown(0, null)).toBe(false);
    expect(isPushDown(130, null)).toBe(false);
  });

  test('down spends token 0, up spends token 1', () => {
    expect(spendTokenOf(MANIFEST, 0, 60)).toEqual({
      pushDown: true,
      token: currency0,
      symbol: token0Symbol,
      otherSymbol: token1Symbol,
      isNative: false,
    });
    expect(spendTokenOf(MANIFEST, 310, 60)).toEqual({
      pushDown: false,
      token: currency1,
      symbol: token1Symbol,
      otherSymbol: token0Symbol,
      isNative: false,
    });
  });

  test('a native token 0 is flagged on the way down only', () => {
    const native = withPool({ currency0: zeroAddress, token0Symbol: 'ETH' });
    expect(spendTokenOf(native, -310, 0).isNative).toBe(true);
    expect(spendTokenOf(native, 310, 0).isNative).toBe(false);
  });

  test('quick target arrows follow the last recorded tick', () => {
    expect(PRESET_TICKS.map((tick) => presetDirectionOf(tick, 60))).toEqual([
      'down',
      'down',
      'down',
      'up',
      'up',
    ]);
    expect(presetDirectionOf(310, 310)).toBe('same');
    expect(presetDirectionOf(130, 310)).toBe('down');
  });

  test('with no recorded tick the arrows follow the sign, and no tile is "same"', () => {
    expect(PRESET_TICKS.map((tick) => presetDirectionOf(tick, null))).toEqual([
      'down',
      'down',
      'down',
      'up',
      'up',
    ]);
  });
});

describe('spend ceiling', () => {
  test('whole tokens to wei, trimmed', () => {
    expect(parseMaxAmountIn('500000')).toBe(parseUnits('500000', 18));
    expect(parseMaxAmountIn(' 0.5 ')).toBe(500000000000000000n);
  });

  test('blank means 500000 tokens', () => {
    expect(parseMaxAmountIn('')).toBe(parseUnits('500000', 18));
    expect(parseMaxAmountIn('   ')).toBe(parseUnits('500000', 18));
  });

  test('refuses zero, negatives, words, and anything above the router limit', () => {
    expect(parseMaxAmountIn('0')).toBeNull();
    expect(parseMaxAmountIn('-1')).toBeNull();
    expect(parseMaxAmountIn('abc')).toBeNull();
    expect(parseMaxAmountIn('1,000')).toBeNull();
    // maxInt256 in wei is the last accepted value: one whole token more is refused.
    const limitTokens = maxInt256 / 10n ** 18n;
    expect(parseMaxAmountIn(String(limitTokens))).toBe(limitTokens * 10n ** 18n);
    expect(parseMaxAmountIn(String(limitTokens + 1n))).toBeNull();
  });
});

describe('checkSwap: the old pre-checks 3 to 6, word for word, in order', () => {
  const base = { targetTick: 310, maxInText: '500000', latestTick: 60, routerAvailable: true };

  test('passes with the checked values', () => {
    expect(checkSwap(base)).toEqual({
      ok: true,
      targetTick: 310,
      maxAmountIn: parseUnits('500000', 18),
    });
  });

  test('3: no router', () => {
    expect(ROUTER_MISSING_MESSAGE).toBe('DemoPoolRouter is not configured on this network.');
    expect(checkSwap({ ...base, routerAvailable: false, targetTick: 1.5 })).toEqual({
      ok: false,
      field: 'router',
      message: ROUTER_MISSING_MESSAGE,
    });
  });

  test('4: target not an integer or out of bounds', () => {
    expect(TARGET_RANGE_MESSAGE).toBe('Target tick must be an integer between -887272 and 887272.');
    for (const targetTick of [1.5, 887273, -887273, Number.NaN]) {
      expect(checkSwap({ ...base, targetTick, maxInText: 'abc' })).toEqual({
        ok: false,
        field: 'target',
        message: TARGET_RANGE_MESSAGE,
      });
    }
  });

  test('5: the pool is already there', () => {
    expect(alreadyAtTickMessage(310)).toBe(
      'Pool is already at tick +310. Choose a different target tick.',
    );
    expect(alreadyAtTickMessage(-130)).toBe(
      'Pool is already at tick -130. Choose a different target tick.',
    );
    expect(checkSwap({ ...base, latestTick: 310, maxInText: 'abc' })).toEqual({
      ok: false,
      field: 'target',
      message: 'Pool is already at tick +310. Choose a different target tick.',
    });
    // Unknown price: nothing to compare with.
    expect(checkSwap({ ...base, latestTick: null }).ok).toBe(true);
  });

  test('6: the ceiling', () => {
    expect(MAX_IN_MESSAGE).toBe('Enter a valid positive Max Input Amount.');
    for (const maxInText of ['0', '-5', 'abc']) {
      expect(checkSwap({ ...base, maxInText })).toEqual({
        ok: false,
        field: 'maxIn',
        message: MAX_IN_MESSAGE,
      });
    }
    expect(checkSwap({ ...base, maxInText: '' })).toEqual({
      ok: true,
      targetTick: 310,
      maxAmountIn: parseUnits('500000', 18),
    });
  });
});

describe('faucet', () => {
  test('both demo tokens, token 0 first', () => {
    expect(faucetTokensOf(MANIFEST)).toEqual([
      { index: 0, address: currency0, symbol: token0Symbol },
      { index: 1, address: currency1, symbol: token1Symbol },
    ]);
  });

  test('a native token 0 is left out', () => {
    const native = withPool({ currency0: zeroAddress, token0Symbol: 'ETH' });
    expect(faucetTokensOf(native)).toEqual([
      { index: 1, address: currency1, symbol: token1Symbol },
    ]);
  });

  test('an unset token 1 is left out', () => {
    expect(faucetTokensOf(withPool({ currency1: zeroAddress }))).toEqual([
      { index: 0, address: currency0, symbol: token0Symbol },
    ]);
  });

  test('wording follows what is really minted', () => {
    expect(faucetCopyOf(faucetTokensOf(MANIFEST))).toEqual({
      action: 'Mint 1,000 of each',
      confirmations: 'Two wallet confirmations, one per token.',
      success: `Minted 1,000 ${token0Symbol} and 1,000 ${token1Symbol}.`,
    });
    const native = withPool({ currency0: zeroAddress, token0Symbol: 'ETH' });
    expect(faucetCopyOf(faucetTokensOf(native))).toEqual({
      action: `Mint 1,000 ${token1Symbol}`,
      confirmations: 'One wallet confirmation.',
      success: `Minted 1,000 ${token1Symbol}.`,
    });
    expect(faucetCopyOf([]).confirmations).toBe('This network has no demo tokens to mint.');
  });
});
