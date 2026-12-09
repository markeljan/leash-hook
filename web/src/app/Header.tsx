import { Link } from '@tanstack/react-router';
import { Logo } from '../ui';
import { MainNav } from './MainNav';
import { NetworkPill } from './NetworkPill';
import { ThemeToggle } from './ThemeToggle';
import { EthPrice } from './Usd';
import { WalletChip } from './WalletChip';

/**
 * The white header: logo, main navigation, network pill and wallet.
 * From 1280px it is one row: logo, navigation, then network, ETH price, theme and wallet. Below
 * that the navigation takes a row of its own under the logo and the controls; on a phone the
 * controls get their own row too.
 */
export function Header() {
  return (
    <header className="border-line border-b bg-surface">
      <div className="mx-auto flex max-w-page flex-wrap items-center gap-x-7 gap-y-3 px-4 py-3.5 sm:px-6 xl:flex-nowrap xl:gap-x-3">
        <Link
          to="/"
          aria-label="Leash home"
          className="inline-flex min-h-11 items-center rounded-control text-ink no-underline hover:text-ink"
        >
          <Logo />
        </Link>
        <MainNav className="order-3 w-full xl:order-none xl:w-auto xl:flex-auto" />
        <div className="relative order-2 flex w-full flex-wrap items-center justify-between gap-2 sm:ml-auto sm:w-auto sm:justify-end xl:order-none xl:ml-0 xl:flex-none xl:flex-nowrap">
          <div className="flex items-center gap-2">
            <NetworkPill />
            <EthPrice className="hidden sm:inline-flex" />
          </div>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <WalletChip />
          </div>
        </div>
      </div>
    </header>
  );
}
