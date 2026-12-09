import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { NetworkStatus } from '../data';
import { createTestNetwork, TestProviders } from '../data/testing/testNetwork';
import type { ChainOverride } from '../lib/overrides';
import { NetworkPill } from './NetworkPill';

const mocks = vi.hoisted(() => ({ status: null as unknown }));

// The pill would otherwise start real reads from the chain.
vi.mock('../data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../data')>()),
  useNetworkStatus: () => mocks.status,
}));

const LIVE: NetworkStatus = { kind: 'live', tone: 'positive', label: 'Live on-chain' };
const NOT_DEPLOYED: NetworkStatus = {
  kind: 'not-deployed',
  tone: 'warning',
  label: 'Not deployed yet',
};
const LOWER_ADDRESS = `0x${'ab'.repeat(20)}`;

/** The pill inside a router that knows `/settings`, with the given saved override in effect. */
async function showPill(
  activeOverride: ChainOverride | undefined,
  { chainId = 1301, path = '/' }: { chainId?: 130 | 1301 | 31337; path?: '/' | '/settings' } = {},
) {
  const network = {
    ...createTestNetwork({ chainId }),
    activeOverride,
    hasOverride: activeOverride !== undefined,
  };
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <NetworkPill />
        <span data-testid="ready" />
      </>
    ),
  });
  const routeTree = rootRoute.addChildren(
    ['/', '/settings'].map((routePath) =>
      createRoute({ getParentRoute: () => rootRoute, path: routePath, component: () => null }),
    ),
  );
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(
    <TestProviders network={network}>
      <RouterProvider router={router as never} />
    </TestProviders>,
  );
  await screen.findByTestId('ready');
  const pill = screen.getByRole('link');
  return { pill, marker: pill.querySelector('[data-custom-values-marker]') };
}

beforeEach(() => {
  mocks.status = LIVE;
});

afterEach(() => {
  cleanup();
});

describe('NetworkPill: the network mark', () => {
  test('Unichain Sepolia shows the testnet tile, as decoration', async () => {
    const { pill } = await showPill(undefined);
    const img = pill.querySelector('img');
    expect(img?.getAttribute('src')).toBe('/logos/unichain-sepolia.svg');
    expect(img?.getAttribute('alt')).toBe('');
    expect(img?.getAttribute('width')).toBe('16');
    expect(img?.getAttribute('height')).toBe('16');
  });

  test('Unichain shows the Unichain mark; Local Anvil has none', async () => {
    const mainnet = await showPill(undefined, { chainId: 130 });
    expect(mainnet.pill.querySelector('img')?.getAttribute('src')).toBe('/logos/unichain.svg');
    cleanup();
    const local = await showPill(undefined, { chainId: 31337 });
    expect(local.pill.querySelector('img')).toBeNull();
  });
});

describe('NetworkPill: the marker for saved values in use', () => {
  test('nothing saved: no marker, and the name does not mention custom values', async () => {
    const { pill, marker } = await showPill(undefined);
    expect(marker).toBeNull();
    expect(pill.textContent).toBe('Network: Unichain Sepolia, Live on-chain. Network settings');
    expect(pill.querySelector('[title]')).toBeNull();
    expect(pill.getAttribute('href')).toBe('/settings');
  });

  test('a saved node address is in use: the marker, the words and the tooltip', async () => {
    const { pill, marker } = await showPill({ rpcUrl: 'http://127.0.0.1:8545' });
    expect(marker).not.toBeNull();
    // The marker is decoration: the words are in the link's name.
    expect(marker?.getAttribute('aria-hidden')).toBe('true');
    expect(marker?.textContent).toBe('');
    expect(pill.textContent).toBe(
      'Network: Unichain Sepolia, Live on-chain, custom values in use. Network settings',
    );
    expect(screen.getByRole('link', { name: /custom values in use/ })).toBe(pill);
    expect(screen.getByTitle('Custom values in use').textContent).toContain('Unichain Sepolia');
    // Out of the flow, so the pill keeps its width.
    expect(marker?.className).toContain('absolute');
    expect(pill.className).toContain('relative');
  });

  test('a saved address is in use', async () => {
    const { marker } = await showPill({ hold: LOWER_ADDRESS });
    expect(marker).not.toBeNull();
  });

  test('saved but not valid, so the built-in value is used: no marker', async () => {
    const { pill, marker } = await showPill({ leashHook: '0x1234', poolId: '0xabcd' });
    expect(marker).toBeNull();
    expect(pill.textContent).not.toContain('custom values');
  });

  test('only blanks saved: no marker', async () => {
    const { marker } = await showPill({ rpcUrl: '   ', leashHook: '' });
    expect(marker).toBeNull();
  });

  test('one valid value among invalid ones: the marker', async () => {
    const { marker } = await showPill({ leashHook: '0x1234', hold: LOWER_ADDRESS });
    expect(marker).not.toBeNull();
  });

  test('together with a network that is not live: both are said', async () => {
    mocks.status = NOT_DEPLOYED;
    const { pill, marker } = await showPill({ rpcUrl: 'http://127.0.0.1:8545' }, { chainId: 130 });
    expect(marker).not.toBeNull();
    expect(pill.textContent).toBe(
      'Network: Unichain Mainnet, Not deployed yet, custom values in use. Network settings',
    );
  });

  test('on Network settings the pill is the current item and keeps the marker', async () => {
    const { pill, marker } = await showPill(
      { rpcUrl: 'http://127.0.0.1:8545' },
      { path: '/settings' },
    );
    expect(pill.getAttribute('aria-current')).toBe('page');
    expect(marker).not.toBeNull();
  });
});
