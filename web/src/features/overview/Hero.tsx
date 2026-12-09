import { Link } from '@tanstack/react-router';
import { ArrowRight, Eye } from 'lucide-react';
import { HeroArt } from '../../art';
import { BrandLogo, buttonClass, Card, Chip } from '../../ui';

/** The ink hero: what Leash is, in one breath, and the two ways in. Its heading is the page's h1. */
export function Hero() {
  return (
    <Card
      variant="hero"
      className="flex flex-wrap items-center gap-x-14 gap-y-8 overflow-hidden"
      aria-labelledby="overview-title"
    >
      <div className="flex min-w-0 flex-[1_1_420px] flex-col items-start gap-5">
        <Chip tone="on-ink">
          <BrandLogo name="uniswap" size={14} />
          Uniswap v4 hook on Unichain
          <BrandLogo name="unichain" size={14} />
        </Chip>
        <h1
          id="overview-title"
          className="text-balance font-display text-page text-white md:text-display"
        >
          Your liquidity, on a leash.
        </h1>
        <p className="max-w-hero-copy text-pretty text-lead-lg text-on-ink-2">
          A strategy moves your range within your limits. It never swaps, and earns only by beating
          hold.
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
        <p className="inline-flex items-center gap-2 text-on-ink-3 text-sm">
          <Eye size={16} strokeWidth={2.2} aria-hidden="true" />
          No wallet needed to look around.
        </p>
      </div>
      <div className="min-w-0 flex-[1_1_400px]">
        <HeroArt />
      </div>
    </Card>
  );
}
