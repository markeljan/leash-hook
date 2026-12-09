/**
 * USD pricing. ETH/USD is read on-chain from the Uniswap v4 ETH/USDC 0.05% pool on Unichain
 * mainnet (StateView.getSlot0), so it works the same on every network the app reads.
 * Token prices come from the demo pool itself: the dollar side (LUSD) is $1 and the other side
 * (LETH) is worth what the pool says, so a balanced deposit is balanced in USD too and every
 * figure moves with the pool. Real ETH, WETH and USDC keep their market prices.
 */

export const ETH_USD_SOURCE = {
  chainId: 130,
  rpcUrl: 'https://mainnet.unichain.org',
  stateView: '0x86e8631a016f9068c3f085faf484ee3f5fdee8f2',
  poolId: '0x3258f413c7a88cda2fa8709a589d221a80f6574f63df5a5b6774485d8acc39d9',
  /** ETH has 18 decimals, USDC 6. */
  decimalsShift: 12,
  label: 'ETH/USDC pool on Unichain',
} as const;

const Q96 = 2 ** 96;

/** USDC per ETH from the pool's sqrtPriceX96 (currency0 = native ETH, currency1 = USDC). */
export function sqrtPriceX96ToEthUsd(sqrtPriceX96: bigint): number {
  const ratio = Number(sqrtPriceX96) / Q96;
  return ratio * ratio * 10 ** ETH_USD_SOURCE.decimalsShift;
}

/** USD per unit, keyed by upper-case symbol. A symbol that is missing has no price. */
export type TokenPrices = Readonly<Record<string, number>>;

const DOLLAR_SYMBOLS = ['LUSD', 'USDC', 'USD₮0', 'USDT'] as const;
const ETH_SYMBOLS = ['ETH', 'WETH'] as const;

export interface PoolPriceInput {
  token0Symbol: string;
  token1Symbol: string;
  /** The pool's tick now: token 1 per token 0 is 1.0001^tick (both 18 decimals). */
  tick: number | null | undefined;
  /** Live ETH/USD, for ETH itself and for a pool with ETH but no dollar side. */
  ethUsd: number | null | undefined;
}

/**
 * USD per token: dollar tokens at $1, ETH at the live price, and the pool's other token through
 * the pool price, so both sides of the pool always agree with each other.
 */
export function tokenPrices({ token0Symbol, token1Symbol, tick, ethUsd }: PoolPriceInput) {
  const prices: Record<string, number> = {};
  for (const symbol of DOLLAR_SYMBOLS) prices[symbol] = 1;
  if (ethUsd !== null && ethUsd !== undefined && Number.isFinite(ethUsd) && ethUsd > 0) {
    for (const symbol of ETH_SYMBOLS) prices[symbol] = ethUsd;
  }
  const s0 = token0Symbol.toUpperCase();
  const s1 = token1Symbol.toUpperCase();
  if (tick !== null && tick !== undefined && Number.isFinite(tick)) {
    // token 1 per token 0.
    const price = 1.0001 ** tick;
    const p0 = prices[s0];
    const p1 = prices[s1];
    if (p0 !== undefined && p1 === undefined) prices[s1] = p0 / price;
    else if (p1 !== undefined && p0 === undefined) prices[s0] = p1 * price;
  }
  for (const [key, value] of Object.entries(prices)) {
    if (!Number.isFinite(value) || value <= 0) delete prices[key];
  }
  return prices as TokenPrices;
}

/** What one unit of a token is worth in USD, or null when the app has no price for it. */
export function unitUsd(symbol: string, prices: TokenPrices | null | undefined): number | null {
  return prices?.[symbol.toUpperCase()] ?? null;
}

/** USD value of a raw token amount (18 decimals by default). */
export function amountUsd(
  amount: bigint | number,
  symbol: string,
  prices: TokenPrices | null | undefined,
  decimals = 18,
): number | null {
  const unit = unitUsd(symbol, prices);
  if (unit === null) return null;
  const n = typeof amount === 'number' ? amount : Number(amount) / 10 ** decimals;
  return Number.isFinite(n) ? n * unit : null;
}

const USD = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
});
const USD_WHOLE = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});
const USD_COMPACT = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
});

/** "$1,551.11", "$31,402" from $10k, "$1.2M" from $1M, "<$0.01" for dust, "—" when unknown. */
export function formatUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs > 0 && abs < 0.01) return value < 0 ? '−<$0.01' : '<$0.01';
  const text =
    abs >= 1_000_000
      ? USD_COMPACT.format(value)
      : abs >= 10_000
        ? USD_WHOLE.format(value)
        : USD.format(value);
  return text.replace('-', '−');
}

/** Signed USD change: "+$12.40" / "−$3.10". */
export function formatSignedUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const body = formatUsd(Math.abs(value));
  return value > 0 ? `+${body}` : value < 0 ? `−${body}` : body;
}
