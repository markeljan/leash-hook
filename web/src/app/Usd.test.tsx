import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { createTestNetwork, fakePublicClient, TestProviders } from '../data/testing/testNetwork';
import { formatSignedUsd, formatUsd, tokenPrices, unitUsd } from '../lib/usd';
import { ETH_USD_SOURCE_TEXT, EthPrice, ethPriceText, sumUsd, Usd } from './Usd';

const E18 = 10n ** 18n;

/** A pool tick where 1 LETH is worth about $2,000 (LUSD is token 0, LETH token 1). */
const TICK = -76_012;
const LETH_USD = 1 / 1.0001 ** TICK;

/** The pool's reads, answering with one observation at `tick`. */
function poolAt(tick: number) {
  return fakePublicClient({
    observe: () => [{ timestamp: 1_700_000_000, tick, feeGrowth0X64: 0n, feeGrowth1X64: 0n }],
    twapTick: () => [tick, true],
    observationCount: () => 1,
    autoQueueLength: () => 0,
    nextId: () => 1n,
  }).publicClient;
}

function withPrice(ui: React.ReactNode, options: { ethUsd?: number; tick?: number } = {}) {
  const network = createTestNetwork(
    options.tick === undefined ? {} : { publicClient: poolAt(options.tick) },
  );
  return render(
    <TestProviders network={network} ethUsd={options.ethUsd}>
      {ui}
    </TestProviders>,
  );
}

afterEach(() => {
  cleanup();
});

describe('EthPrice', () => {
  test('the live price in whole dollars, with its source in a tooltip', () => {
    withPrice(<EthPrice />, { ethUsd: 1551.49 });
    expect(screen.getByText('ETH')).toBeTruthy();
    expect(screen.getByText('$1,551')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'ETH price source' })).toBeTruthy();
    expect(screen.getByRole('tooltip').textContent).toBe(ETH_USD_SOURCE_TEXT);
  });

  test('nothing at all while the price is unknown', () => {
    const { container } = withPrice(<EthPrice />);
    expect(container.textContent).toBe('');
  });

  test('ethPriceText rounds to the dollar', () => {
    expect(ethPriceText(1999.6)).toBe('$2,000');
  });
});

describe('tokenPrices', () => {
  const pool = { token0Symbol: 'LUSD', token1Symbol: 'LETH' };

  test('LUSD is $1 and LETH is worth what the pool says: 1 / 1.0001^tick', () => {
    const prices = tokenPrices({ ...pool, tick: TICK, ethUsd: null });
    expect(prices.LUSD).toBe(1);
    expect(prices.LETH).toBeCloseTo(LETH_USD, 9);
    expect(prices.LETH).toBeGreaterThan(1999);
    expect(prices.LETH).toBeLessThan(2001);
    expect(tokenPrices({ ...pool, tick: 0, ethUsd: null }).LETH).toBe(1);
  });

  test('no tick: LUSD keeps $1, LETH has no price', () => {
    for (const tick of [null, undefined]) {
      const prices = tokenPrices({ ...pool, tick, ethUsd: 2000 });
      expect(prices.LUSD).toBe(1);
      expect(prices.LETH).toBeUndefined();
      expect(unitUsd('LETH', prices)).toBeNull();
    }
  });

  test('the ETH price prices ETH and WETH, never LETH', () => {
    const prices = tokenPrices({ ...pool, tick: TICK, ethUsd: 3000 });
    expect(prices.ETH).toBe(3000);
    expect(prices.WETH).toBe(3000);
    expect(prices.LETH).toBeCloseTo(LETH_USD, 9);
    const noEth = tokenPrices({ ...pool, tick: TICK, ethUsd: null });
    expect(noEth.ETH).toBeUndefined();
    expect(noEth.WETH).toBeUndefined();
  });

  test('symbols are case-insensitive', () => {
    const prices = tokenPrices({
      token0Symbol: 'lusd',
      token1Symbol: 'leth',
      tick: TICK,
      ethUsd: 2000,
    });
    expect(prices.LETH).toBeCloseTo(LETH_USD, 9);
    expect(unitUsd('leth', prices)).toBeCloseTo(LETH_USD, 9);
    expect(unitUsd('Lusd', prices)).toBe(1);
    expect(unitUsd('weth', prices)).toBe(2000);
  });
});

describe('Usd', () => {
  test('LETH at the pool price, LUSD at $1, signed on request', async () => {
    withPrice(
      <>
        <Usd amount={3n * E18} symbol="LETH" />
        <Usd amount={5n * E18} symbol="LUSD" />
        <Usd amount={-(E18 / 100n)} symbol="LETH" signed srLabel="gain" />
      </>,
      { tick: TICK },
    );
    expect(await screen.findByText(formatUsd(3 * LETH_USD))).toBeTruthy();
    expect(formatUsd(3 * LETH_USD)).toBe('$5,999.51');
    expect(screen.getByText('$5.00')).toBeTruthy();
    expect(screen.getByText(formatSignedUsd(-LETH_USD / 100))).toBeTruthy();
    expect(formatSignedUsd(-LETH_USD / 100)).toBe('−$20.00');
    expect(screen.getByText('gain')).toBeTruthy();
  });

  test('the ETH price alone does not price LETH; LUSD stays $1', () => {
    const { container } = withPrice(
      <>
        <Usd amount={E18} symbol="LETH" />
        <Usd amount={5n * E18} symbol="LUSD" />
      </>,
      { ethUsd: 2000 },
    );
    expect(container.textContent).toBe('$5.00');
  });

  test('no pool price or no amount: renders nothing', () => {
    const { container } = withPrice(
      <>
        <Usd amount={E18} symbol="LETH" />
        <Usd amount={null} symbol="LUSD" />
      </>,
    );
    expect(container.textContent).toBe('');
  });
});

describe('sumUsd', () => {
  test('adds priced parts; one unpriced part makes the sum unknown', () => {
    const prices = tokenPrices({
      token0Symbol: 'LUSD',
      token1Symbol: 'LETH',
      tick: TICK,
      ethUsd: null,
    });
    expect(
      sumUsd(
        [
          { amount: 1000, symbol: 'LUSD' },
          { amount: 1000, symbol: 'LETH' },
        ],
        prices,
      ),
    ).toBeCloseTo(1000 + 1000 * LETH_USD, 6);
    const noTick = tokenPrices({
      token0Symbol: 'LUSD',
      token1Symbol: 'LETH',
      tick: null,
      ethUsd: 2000,
    });
    expect(sumUsd([{ amount: 1000, symbol: 'LETH' }], noTick)).toBeNull();
    expect(sumUsd([{ amount: 1000, symbol: 'LUSD' }], noTick)).toBe(1000);
    expect(sumUsd([{ amount: 1000, symbol: 'LETH' }], null)).toBeNull();
  });
});
