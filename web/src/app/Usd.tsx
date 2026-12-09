import { useEthUsd, useTokenPrices } from '../data';
import {
  amountUsd,
  ETH_USD_SOURCE,
  formatSignedUsd,
  formatUsd,
  type TokenPrices,
} from '../lib/usd';
import { cn, Tooltip } from '../ui';

/** What the ETH price is and where it comes from: the tooltip of every ETH price readout. */
export const ETH_USD_SOURCE_TEXT = `Live from the ${ETH_USD_SOURCE.label}, read on-chain.`;

/** How the demo tokens are priced: the tooltip of every demo-token price readout. */
export const TOKEN_USD_SOURCE_TEXT =
  'LUSD is $1. LETH is priced by the demo pool, so both sides always balance.';

const WHOLE_USD = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

/** "$1,551" for the header: whole dollars read faster at a glance. */
export function ethPriceText(ethUsd: number): string {
  return WHOLE_USD.format(ethUsd);
}

/**
 * The live ETH price as a small header readout, with its source in a tooltip. Nothing at all
 * while the price is not known, so the header never shows a placeholder.
 */
export function EthPrice({ className }: { className?: string }) {
  const ethUsd = useEthUsd();
  if (ethUsd === null) return null;
  return (
    <Tooltip
      content={ETH_USD_SOURCE_TEXT}
      label="ETH price source"
      side="bottom"
      className={cn('min-h-11 text-sm', className)}
    >
      <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap" data-eth-price="">
        <span className="font-medium text-ink-3">ETH</span>
        <span className="font-semibold text-ink tabular-nums">{ethPriceText(ethUsd)}</span>
      </span>
    </Tooltip>
  );
}

export interface UsdProps {
  /** A raw token amount (wei) or a plain number of tokens. Null: nothing is shown. */
  amount: bigint | number | null | undefined;
  symbol: string;
  /** "+$12.40" instead of "$12.40". */
  signed?: boolean;
  /** A word before the figure, such as "Fee". */
  prefix?: string;
  /** Words for screen readers only, before the figure, such as "worth". */
  srLabel?: string;
  className?: string;
}

/**
 * A token amount in USD, as secondary text (ink-3, tabular). Renders nothing while the
 * price or the amount is unknown, so it never blocks or breaks the figure it sits next to.
 */
export function Usd({ amount, symbol, signed = false, prefix, srLabel, className }: UsdProps) {
  const prices = useTokenPrices();
  if (amount === null || amount === undefined) return null;
  const value = amountUsd(amount, symbol, prices);
  if (value === null) return null;
  return (
    <span className={cn('text-ink-3 tabular-nums', className)} data-usd="">
      {prefix ? `${prefix} ` : null}
      {srLabel ? <span className="sr-only">{srLabel} </span> : null}
      {signed ? formatSignedUsd(value) : formatUsd(value)}
    </span>
  );
}

/** Sum of several token amounts in USD, or null when any of them has no price. */
export function sumUsd(
  parts: readonly { amount: bigint | number; symbol: string }[],
  prices: TokenPrices | null,
): number | null {
  let total = 0;
  for (const part of parts) {
    const value = amountUsd(part.amount, part.symbol, prices);
    if (value === null) return null;
    total += value;
  }
  return total;
}
