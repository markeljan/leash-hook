/** Paths of the app's routes (see src/router.tsx). */
export type AppPath = '/' | '/compare' | '/deposit' | '/positions' | '/testnet' | '/settings';

export interface NavItem {
  to: AppPath;
  label: string;
}

/** Main navigation, in the designed order. Network settings is reached from the network pill. */
export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Overview' },
  { to: '/compare', label: 'Compare' },
  { to: '/deposit', label: 'Open a position' },
  { to: '/positions', label: 'My positions' },
  { to: '/testnet', label: 'Testnet tools' },
];

export const APP_NAME = 'Leash';

/** Title of the page shown when no route matches. */
export const NOT_FOUND_TITLE = 'Page not found';

/** Id of the element the skip link jumps to (`<main>` in the shell). */
export const MAIN_CONTENT_ID = 'main-content';

/** "Compare strategies · Leash"; the home page is just "Leash". */
export function documentTitleFor(pageTitle: string | undefined, isHome: boolean): string {
  if (isHome || !pageTitle) return APP_NAME;
  return `${pageTitle} · ${APP_NAME}`;
}
