import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { NetworkProvider, useNetwork } from './hooks/useNetwork';
import { createAppRouter } from './router';

// The shell's network pill would otherwise start real reads from the chain.
vi.mock('./data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./data')>()),
  useNetworkStatus: () => ({ kind: 'live', tone: 'positive', label: 'Live on-chain' }),
  // My positions (src/features/positions): the list, the price marker and the fee vault stay
  // in their "still reading" state, so the routing tests send nothing to the chain.
  useTelemetry: () => ({ data: undefined, isError: false, isFetching: false }),
  usePositions: () => ({
    data: undefined,
    isError: false,
    nextId: null,
    pinnedIds: [],
    isLoadingFirst: true,
  }),
  useAuthorFees: () => ({ data: undefined, isError: false }),
  // Open a position (src/features/deposit): no replay results and no wallet balances yet.
  // Compare strategies (src/features/compare) also reads the rules' validation and the bounds
  // of the history slider from the same hook.
  useCompare: () => ({
    view: 'loading',
    rows: undefined,
    validation: {},
    candidates: [],
    minWindow: 2,
    maxSafeWindow: 512,
    displayWindow: 64,
    isPlaceholderData: false,
    error: null,
    refetch: async () => undefined,
  }),
  useTokenBalances: () => ({ data: undefined, isError: false, isLoading: false }),
  // The review's fee line: the strategy's own fee read has not answered either.
  useStrategyFee: () => ({
    data: undefined,
    perfFeeBps: undefined,
    isError: false,
    isLoading: false,
  }),
}));

afterEach(() => {
  cleanup();
});

/** Stands in for Network settings: switches between Unichain Mainnet and Sepolia. */
function NetworkTestControls() {
  const { setChainId } = useNetwork();
  return (
    <>
      <button type="button" onClick={() => setChainId(1301)}>
        Select sepolia
      </button>
      <button type="button" onClick={() => setChainId(130)}>
        Select mainnet
      </button>
    </>
  );
}

function renderAt(path: string) {
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NetworkProvider>
        <RouterProvider router={router} />
        <NetworkTestControls />
      </NetworkProvider>
    </QueryClientProvider>,
  );
  return router;
}

const ROUTES = [
  { path: '/', heading: 'Your liquidity, on a leash.', title: 'Leash', nav: 'Overview' },
  {
    path: '/compare',
    heading: 'Compare strategies',
    title: 'Compare strategies · Leash',
    nav: 'Compare',
  },
  {
    path: '/deposit',
    heading: 'Open a position',
    title: 'Open a position · Leash',
    nav: 'Open a position',
  },
  {
    path: '/positions',
    heading: 'My positions',
    title: 'My positions · Leash',
    nav: 'My positions',
  },
  {
    path: '/testnet',
    heading: 'Testnet tools',
    title: 'Testnet tools · Leash',
    nav: 'Testnet tools',
  },
  {
    path: '/settings',
    heading: 'Network settings',
    title: 'Network settings · Leash',
    nav: null,
  },
] as const;

function currentNavLinks(): string[] {
  const nav = screen.getByRole('navigation', { name: 'Main' });
  return within(nav)
    .getAllByRole('link')
    .filter((link) => link.getAttribute('aria-current') === 'page')
    .map((link) => link.textContent ?? '');
}

describe('routes', () => {
  test.each(ROUTES)(
    '$path renders its page inside the shell',
    async ({ path, heading, title, nav }) => {
      renderAt(path);
      expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeDefined();
      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
      await waitFor(() => expect(document.title).toBe(title));
      // The shell is around it: header, main navigation, one <main>.
      expect(screen.getByRole('banner')).toBeDefined();
      expect(screen.getByRole('main').id).toBe('main-content');
      expect(screen.getByRole('link', { name: 'Leash home' }).getAttribute('href')).toBe('/');
      // The navigation marks exactly the current page (none on Network settings).
      expect(currentNavLinks()).toEqual(nav ? [nav] : []);
    },
  );

  test('an unknown address shows the not-found page inside the shell', async () => {
    renderAt('/no/such/page');
    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeDefined();
    await waitFor(() => expect(document.title).toBe('Page not found · Leash'));
    expect(screen.getByRole('banner')).toBeDefined();
    expect(currentNavLinks()).toEqual([]);
    expect(screen.getByRole('link', { name: 'Go to Overview' }).getAttribute('href')).toBe('/');
  });

  test('the network pill links to Network settings and is the current item there', async () => {
    renderAt('/settings');
    await screen.findByRole('heading', { level: 1, name: 'Network settings' });
    const pill = screen.getByRole('link', { name: /Unichain Mainnet/ });
    expect(pill.getAttribute('href')).toBe('/settings');
    expect(pill.getAttribute('aria-current')).toBe('page');
    expect(pill.textContent).toContain('Live on-chain');
    // Network settings is drawn without the footer.
    expect(screen.queryByText('Presentation deck')).toBeNull();
  });

  test('on a test network the strip links to Testnet tools; the footer links to the deck', async () => {
    renderAt('/compare');
    await screen.findByRole('heading', { level: 1, name: 'Compare strategies' });
    fireEvent.click(screen.getByRole('button', { name: 'Select sepolia' }));
    expect(
      screen.getByText('Testnet preview on Unichain Sepolia. Demo tokens only, no real funds.'),
    ).toBeDefined();
    expect(screen.getByRole('link', { name: 'Get demo tokens' }).getAttribute('href')).toBe(
      '/testnet',
    );
    expect(screen.getByRole('link', { name: 'Presentation deck' }).getAttribute('href')).toBe(
      '/slides.html',
    );
  });

  test('off a test network the strip is gone and the pill names the new network', async () => {
    renderAt('/compare');
    await screen.findByRole('heading', { level: 1, name: 'Compare strategies' });
    fireEvent.click(screen.getByRole('button', { name: 'Select sepolia' }));
    expect(screen.getByRole('link', { name: 'Get demo tokens' })).toBeDefined();

    fireEvent.click(screen.getByRole('button', { name: 'Select mainnet' }));
    expect(screen.queryByText(/Testnet preview on/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Get demo tokens' })).toBeNull();
    expect(screen.getByRole('link', { name: /Unichain Mainnet/ }).getAttribute('href')).toBe(
      '/settings',
    );
  });

  test('a navigation changes the page, the title and tells screen readers', async () => {
    const router = renderAt('/');
    await screen.findByRole('heading', { level: 1, name: 'Your liquidity, on a leash.' });
    const announcer = () =>
      screen.getAllByRole('status').find((el) => el.getAttribute('aria-live') === 'polite');
    // Nothing is announced for the page the visit started on.
    expect(announcer()?.textContent).toBe('');

    await act(() => router.navigate({ to: '/positions' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'My positions' })).toBeDefined();
    await waitFor(() => expect(document.title).toBe('My positions · Leash'));
    await waitFor(() => expect(announcer()?.textContent).toBe('My positions'));
    expect(currentNavLinks()).toEqual(['My positions']);

    await act(() => router.navigate({ to: '/' }));
    await screen.findByRole('heading', { level: 1, name: 'Your liquidity, on a leash.' });
    await waitFor(() => expect(document.title).toBe('Leash'));
    await waitFor(() => expect(announcer()?.textContent).toBe('Overview'));
  });
});
