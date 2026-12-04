import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { HeroArt } from '../../art';
import { buttonClass, Card, Chip } from '../../ui';

/** The ink hero: what Leash is, in one breath, and the two ways in. Its heading is the page's h1. */
export function Hero() {
  return (
    <Card
      variant="hero"
      className="flex flex-wrap items-center gap-x-14 gap-y-8 overflow-hidden"
      aria-labelledby="overview-title"
    >
      <div className="flex min-w-0 flex-[1_1_420px] flex-col items-start gap-5">
        <Chip tone="on-ink">Uniswap v4 hook on Unichain</Chip>
        <h1
          id="overview-title"
          className="text-balance font-display text-page text-white md:text-display"
        >
          Your liquidity, on a leash.
        </h1>
        <p className="max-w-hero-copy text-pretty text-lead-lg text-on-ink-2">
          Let a strategy keep your Uniswap v4 range where the trading is. You set limits it cannot
          cross. It never swaps your tokens, and it only earns a fee when it beats leaving your
          position alone.
        </p>
        <div className="mt-1 flex flex-wrap gap-3">
          <Link to="/compare" className={buttonClass({ variant: 'on-ink' })}>
            Compare strategies
            <ArrowRight size={18} strokeWidth={2.2} aria-hidden="true" />
          </Link>
          <Link to="/deposit" className={buttonClass({ variant: 'on-ink-outline' })}>
            Open a position
          </Link>
        </div>
        <p className="text-on-ink-3 text-sm">
          No wallet needed to look around. Everything on this page is read straight from the chain.
        </p>
      </div>
      <div className="min-w-0 flex-[1_1_400px]">
        <HeroArt />
      </div>
    </Card>
  );
}
