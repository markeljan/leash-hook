import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  type RouterHistory,
} from '@tanstack/react-router';
import { AppShell } from './app/AppShell';
import { NotFound } from './app/NotFound';
import { RouteError } from './app/RouteError';
import { RoutePending } from './app/RoutePending';

/**
 * The route table. Code-defined (no codegen): to add a page, add a `createRoute` below and list
 * it in `routeTree`.
 *
 * - Every page is its own lazy chunk (`src/pages/<Name>.tsx`, named export `<Name>Page`).
 * - `staticData.title` names the page: it becomes the document title ("<title> · Leash"; the home
 *   page is just "Leash") and is what screen readers hear after a navigation.
 * - The root route renders the shell (`AppShell`), so the not-found, loading and error views all
 *   appear inside it.
 */
const rootRoute = createRootRoute({
  component: AppShell,
  notFoundComponent: NotFound,
});

const overviewRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  staticData: { title: 'Overview' },
  component: lazyRouteComponent(() => import('./pages/Overview'), 'OverviewPage'),
});

const compareRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/compare',
  staticData: { title: 'Compare strategies' },
  component: lazyRouteComponent(() => import('./pages/Compare'), 'ComparePage'),
});

const depositRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/deposit',
  staticData: { title: 'Open a position' },
  component: lazyRouteComponent(() => import('./pages/Deposit'), 'DepositPage'),
});

const positionsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/positions',
  staticData: { title: 'My positions' },
  component: lazyRouteComponent(() => import('./pages/Positions'), 'PositionsPage'),
});

const testnetRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/testnet',
  staticData: { title: 'Testnet tools' },
  component: lazyRouteComponent(() => import('./pages/Testnet'), 'TestnetPage'),
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  staticData: { title: 'Network settings' },
  component: lazyRouteComponent(() => import('./pages/Settings'), 'SettingsPage'),
});

const routeTree = rootRoute.addChildren([
  overviewRoute,
  compareRoute,
  depositRoute,
  positionsRoute,
  testnetRoute,
  settingsRoute,
]);

/**
 * Builds a router. The app uses the `router` below (browser history); a test passes
 * `createMemoryHistory({ initialEntries: ['/compare'] })`.
 */
export function createAppRouter(history?: RouterHistory) {
  return createRouter({
    routeTree,
    history,
    // Hovering or focusing a link downloads that page's code before the click.
    defaultPreload: 'intent',
    // A new navigation starts at the top of the page; back and forward return to where you were.
    scrollRestoration: true,
    defaultPendingComponent: RoutePending,
    defaultErrorComponent: RouteError,
  });
}

export type AppRouter = ReturnType<typeof createAppRouter>;

export const router = createAppRouter();

declare module '@tanstack/react-router' {
  /** Makes `<Link to>`, `useNavigate()` and friends know the app's routes. */
  interface Register {
    router: AppRouter;
  }
  /** What a route may put in `staticData`. */
  interface StaticDataRouteOption {
    /** The page's name, for the document title and the route announcement. */
    title?: string;
  }
}
