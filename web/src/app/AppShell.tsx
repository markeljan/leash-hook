import { Outlet } from '@tanstack/react-router';
import { ToastRegion } from '../ui';
import { Header } from './Header';
import { MAIN_CONTENT_ID } from './nav';
import { RouteAnnouncer } from './RouteAnnouncer';
import { SkipLink } from './SkipLink';
import { TestnetStrip } from './TestnetStrip';
import { WalletNotice } from './WalletNotice';

/**
 * The frame around every page: skip link, testnet strip, header, wallet notice, `<main>` and the
 * toast stack. It is the root route's component, so it mounts once and stays while pages change.
 */
export function AppShell() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <TestnetStrip />
      <Header />
      <WalletNotice />
      <main id={MAIN_CONTENT_ID} tabIndex={-1} className="flex-1 outline-none">
        <Outlet />
      </main>
      <RouteAnnouncer />
      {/* Inside the router on purpose: a toast's action can be a router <Link>. */}
      <ToastRegion />
    </div>
  );
}
