import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { NetworkStatus, PoolTelemetryData } from '../../data';
import {
  createTestNetwork,
  createTestQueryClient,
  TestProviders,
} from '../../data/testing/testNetwork';
import { DEPLOYMENTS } from '../../generated/deployments';
import { type NetworkContextValue, NetworkProvider } from '../../hooks/useNetwork';
import { SettingsPage } from '../../pages/Settings';
import type { Wallet } from '../../wallet';

const mainnetDeployment = DEPLOYMENTS[130];
const sepolia = DEPLOYMENTS[1301];
const STORAGE_KEY = 'leash.overrides.v1';
const LOWER_ADDRESS = `0x${'ab'.repeat(20)}`;
const POOL_ID = `0x${'cd'.repeat(32)}`;
const LOCAL_NODE = 'http://127.0.0.1:8545';

const mocks = vi.hoisted(() => ({
  wallet: null as unknown,
  telemetry: null as unknown,
  status: null as unknown,
  switchChain: null as unknown,
  clearError: null as unknown,
}));

vi.mock('../../wallet', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../wallet')>()),
  useWallet: () => mocks.wallet,
  getWalletState: () => mocks.wallet,
  switchChain: (id: number) => (mocks.switchChain as (id: number) => Promise<boolean>)(id),
  clearError: () => (mocks.clearError as () => void)(),
}));

vi.mock('../../data', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data')>()),
  useTelemetry: () => mocks.telemetry,
  useNetworkStatus: () => mocks.status,
}));

const STATUS: Record<NetworkStatus['kind'], NetworkStatus> = {
  live: { kind: 'live', tone: 'positive', label: 'Live on-chain' },
  'not-deployed': { kind: 'not-deployed', tone: 'warning', label: 'Not deployed yet' },
  offline: { kind: 'offline', tone: 'negative', label: 'Network offline' },
};

function telemetryData(observationCount: number): PoolTelemetryData {
  return {
    observations: [],
    latestTick: observationCount === 0 ? null : 60,
    twapTick: observationCount === 0 ? null : 60,
    hasTwap: observationCount > 0,
    observationCount,
    autoQueueLength: 0,
    nextId: BigInt(1),
  };
}

function setChain(
  state: 'loaded' | 'empty' | 'loading' | 'error' | 'stale-error' | 'not-deployed',
) {
  const data =
    state === 'loaded' || state === 'stale-error'
      ? telemetryData(12)
      : state === 'empty'
        ? telemetryData(0)
        : undefined;
  const isError = state === 'error' || state === 'stale-error';
  mocks.telemetry = { data, isError, isFetching: state === 'loading' };
  mocks.status =
    state === 'not-deployed' ? STATUS['not-deployed'] : isError ? STATUS.offline : STATUS.live;
}

function setWallet(overrides: Partial<Wallet> = {}) {
  mocks.wallet = {
    mode: 'injected',
    status: 'disconnected',
    address: undefined,
    chainId: undefined,
    connectorName: undefined,
    isConnected: false,
    isSwitchingChain: false,
    error: null,
    errorCode: null,
    unavailableReason: null,
    unavailableCode: null,
    canRetry: false,
    connect: vi.fn(),
    disconnect: vi.fn(),
    switchChain: vi.fn(),
    writeContract: vi.fn(),
    retry: vi.fn(),
    clearError: vi.fn(),
    ...overrides,
  };
}

function connectOn(chainId: number) {
  setWallet({
    status: 'connected',
    isConnected: true,
    address: LOWER_ADDRESS as Wallet['address'],
    chainId,
  });
}

/** The page inside a router that knows the paths it links to. */
async function showInside(wrap: (page: ReactNode) => ReactNode) {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <SettingsPage />
        <span data-testid="ready" />
      </>
    ),
  });
  const routeTree = rootRoute.addChildren(
    ['/', '/settings', '/testnet'].map((path) =>
      createRoute({ getParentRoute: () => rootRoute, path, component: () => null }),
    ),
  );
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/settings'] }),
  });
  render(wrap(<RouterProvider router={router as never} />));
  await screen.findByTestId('ready');
  return router;
}

/** With a hand-made network: what the page asks of `useNetwork()`. */
function show(network: NetworkContextValue = createTestNetwork()) {
  return showInside((page) => <TestProviders network={network}>{page}</TestProviders>);
}

/** With the real `<NetworkProvider>`: selection, storage and the wallet rule end to end. */
function showLive() {
  return showInside((page) => (
    <TestProviders network={createTestNetwork()} queryClient={createTestQueryClient()}>
      <NetworkProvider>{page}</NetworkProvider>
    </TestProviders>
  ));
}

const CARD_ORDER = ['Unichain', 'Unichain Sepolia', 'Local Anvil'];

/** A network card by its title (the cards come in the order of the supported chain ids). */
function networkButton(name: string) {
  const buttons = within(screen.getByRole('group', { name: 'Network' })).getAllByRole('button');
  const button = buttons[CARD_ORDER.indexOf(name)];
  if (!button) throw new Error(`no network card "${name}"`);
  expect(within(button).getByText(name)).toBeTruthy();
  return button;
}

function overrideForm() {
  return screen.getByRole('form', { name: 'Custom node and contracts' });
}

function field(label: string) {
  return within(overrideForm()).getByLabelText(label) as HTMLInputElement;
}

function effectCard() {
  return screen.getByRole('region', { name: 'In effect now' });
}

let switchChain: ReturnType<typeof vi.fn<(id: number) => Promise<boolean>>>;
let clearError: ReturnType<typeof vi.fn<() => void>>;

beforeEach(() => {
  window.localStorage.clear();
  setWallet();
  setChain('loaded');
  switchChain = vi.fn(async () => true);
  clearError = vi.fn();
  mocks.switchChain = switchChain;
  mocks.clearError = clearError;
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('Network settings: what is on the page', () => {
  test('header, the three networks and the current one', async () => {
    await show();
    expect(screen.getByRole('heading', { level: 1, name: 'Network settings' })).toBeTruthy();
    expect(
      screen.getByText(
        'Choose which network the app reads from. Most people never need anything below the first card.',
      ),
    ).toBeTruthy();

    const buttons = within(screen.getByRole('group', { name: 'Network' })).getAllByRole('button');
    expect(buttons.map((button) => button.getAttribute('aria-pressed'))).toEqual([
      'false',
      'true',
      'false',
    ]);
    const mainnet = networkButton('Unichain');
    expect(within(mainnet).getByText('130')).toBeTruthy();
    expect(within(mainnet).getByText('Mainnet.')).toBeTruthy();
    expect(within(mainnet).getByText('Live')).toBeTruthy();

    const testnet = networkButton('Unichain Sepolia');
    expect(within(testnet).getByText('1301')).toBeTruthy();
    expect(
      within(testnet).getByText(
        `Testnet with a seeded ${sepolia.demoPool.token0Symbol} / ${sepolia.demoPool.token1Symbol} demo pool.`,
      ),
    ).toBeTruthy();
    expect(within(testnet).getByText('Live · selected')).toBeTruthy();

    const anvil = networkButton('Local Anvil');
    expect(within(anvil).getByText('31337')).toBeTruthy();
    expect(within(anvil).getByText('A node on your own machine, for developers.')).toBeTruthy();
    expect(within(anvil).getByText('Needs your own addresses')).toBeTruthy();

    // True for every card: the wallet is only asked when the chosen network has contracts.
    expect(
      screen.getByText(
        'If your wallet is connected, switching here asks it to switch too, when that network is live.',
      ),
    ).toBeTruthy();
  });

  test('the form: ten blank fields with the built-in deployment as placeholders', async () => {
    await show();
    expect(screen.getByText('Applies to Unichain Sepolia (1301)')).toBeTruthy();
    expect(
      screen.getByText(
        'For developers. Leave a field blank to use the built-in deployment shown in grey. Saved in this browser only.',
      ),
    ).toBeTruthy();
    const inputs = within(overrideForm()).getAllByRole('textbox') as HTMLInputElement[];
    expect(inputs.map((input) => input.value)).toEqual(Array.from({ length: 10 }, () => ''));
    expect(inputs.map((input) => input.placeholder)).toEqual([
      sepolia.rpcUrl,
      sepolia.leashHook,
      sepolia.backtester,
      sepolia.swapRouter,
      sepolia.demoPool.poolId,
      sepolia.demoPool.currency0,
      sepolia.demoPool.currency1,
      sepolia.strategies.hold,
      sepolia.strategies.trailing,
      sepolia.strategies.volatility,
    ]);
    expect(field('Node address (RPC URL)').type).toBe('url');
    expect(field(`Token 0 (${sepolia.demoPool.token0Symbol})`).name).toBe('currency0');
    expect(field('VolatilityWidth strategy').name).toBe('volatility');

    expect(within(overrideForm()).getByRole('button', { name: 'Reset to built-in' })).toBeTruthy();
    expect(
      within(overrideForm()).getByRole('button', { name: 'Save for this browser' }),
    ).toBeTruthy();
    const cancel = within(overrideForm()).getByRole('link', { name: 'Cancel' });
    expect(cancel.getAttribute('href')).toBe('/');
  });

  test('a network without contracts shows zero addresses, never another network’s', async () => {
    setChain('not-deployed');
    await show(createTestNetwork({ chainId: 31337 }));
    const anvil = DEPLOYMENTS[31337];
    expect(screen.getByText('Applies to Local Anvil (31337)')).toBeTruthy();
    expect(field('LeashHook').placeholder).toBe(anvil.leashHook);
    expect(field('Node address (RPC URL)').placeholder).toBe(anvil.rpcUrl);
  });
});

describe('Network settings: the states of “In effect now”', () => {
  test('loaded: the node, the contract and the readings the pool answered with', async () => {
    await show();
    const card = within(effectCard());
    expect(card.getByText('Built-in deployment')).toBeTruthy();
    expect(
      card.getByText(
        'The app is using the built-in deployment for Unichain Sepolia. Nothing is saved for it in this browser.',
      ),
    ).toBeTruthy();
    expect(card.getByText('Live on-chain')).toBeTruthy();
    expect(card.getByText(sepolia.rpcUrl)).toBeTruthy();
    expect(card.getByText('Price readings in the pool')).toBeTruthy();
    expect(card.getByText('12')).toBeTruthy();
    const link = card.getByRole('link', { name: /opens the block explorer/ });
    expect(link.getAttribute('href')).toBe(`${sepolia.explorerUrl}/address/${sepolia.leashHook}`);
    expect(link.textContent).toContain(`LeashHook contract ${sepolia.leashHook}`);
    // The new-tab words come from the chip (`externalHint`), once.
    expect(link.textContent?.endsWith('(opens the block explorer in a new tab)')).toBe(true);
    expect(link.textContent?.match(/new tab/g)).toHaveLength(1);
    expect(link.getAttribute('target')).toBe('_blank');
  });

  test('loading: says it is asking the node', async () => {
    setChain('loading');
    await show();
    const card = within(effectCard());
    expect(card.getByText('Asking the node…')).toBeTruthy();
    expect(card.queryByText('Price readings in the pool')).toBeNull();
    // What is asked is known before the answer; the status is not.
    expect(card.getByText(sepolia.rpcUrl)).toBeTruthy();
    expect(card.queryByText('Status')).toBeNull();
  });

  test('error with nothing cached: the unreachable state, and the card says offline', async () => {
    setChain('error');
    await show();
    const card = within(effectCard());
    expect(card.getByRole('heading', { name: 'The line went quiet' })).toBeTruthy();
    expect(card.getByRole('button', { name: 'Try again' })).toBeTruthy();
    // No link to the page it is on: the form for another node is right below.
    expect(card.queryByRole('link', { name: 'Use another node' })).toBeNull();
    // Which node did not answer stays on screen.
    expect(card.getByText(sepolia.rpcUrl)).toBeTruthy();
    expect(card.getByText('Network offline')).toBeTruthy();
    expect(card.queryByText('Price readings in the pool')).toBeNull();
    const testnet = networkButton('Unichain Sepolia');
    expect(within(testnet).getByText('Selected')).toBeTruthy();
    expect(within(testnet).getByText('Network offline')).toBeTruthy();
  });

  test('a failed refresh keeps what was read, and says the network is offline', async () => {
    setChain('stale-error');
    await show();
    const card = within(effectCard());
    expect(card.getByText('12')).toBeTruthy();
    expect(card.getByText('Network offline')).toBeTruthy();
    expect(card.queryByText('The line went quiet')).toBeNull();
  });

  test('empty: the pool answered but has no price history', async () => {
    setChain('empty');
    await show();
    const card = within(effectCard());
    expect(card.getByRole('heading', { name: 'No price history yet' })).toBeTruthy();
    expect(card.getByRole('link', { name: 'Testnet tools' }).getAttribute('href')).toBe('/testnet');
    expect(card.getByText('0')).toBeTruthy();
  });

  test('not deployed: the shared not-live state with the way back to the testnet', async () => {
    setChain('not-deployed');
    const setChainId = vi.fn();
    await show(
      createTestNetwork({
        chainId: 130,
        isReady: false,
        isChainDeployed: (id) => id === 1301,
        setChainId,
      }),
    );
    const card = within(effectCard());
    expect(card.getByText('Unichain Mainnet is not live yet.')).toBeTruthy();
    // No link to the page it is on.
    expect(card.queryByRole('link', { name: 'Network settings' })).toBeNull();
    fireEvent.click(card.getByRole('button', { name: 'Use Unichain Sepolia' }));
    expect(setChainId).toHaveBeenCalledWith(1301);

    const mainnet = networkButton('Unichain');
    expect(mainnet.getAttribute('aria-pressed')).toBe('true');
    expect(within(mainnet).getByText('Selected')).toBeTruthy();
    expect(within(mainnet).getByText('Not deployed yet')).toBeTruthy();
    expect(within(networkButton('Unichain Sepolia')).getByText('Live')).toBeTruthy();
    expect(screen.getByText('Applies to Unichain Mainnet (130)')).toBeTruthy();
  });
});

describe('Network settings: choosing a network', () => {
  test('a card is the old header switcher: selectChain, not setChainId', async () => {
    const selectChain = vi.fn();
    const setChainId = vi.fn();
    await show(createTestNetwork({ selectChain, setChainId }));
    fireEvent.click(networkButton('Unichain'));
    fireEvent.click(networkButton('Local Anvil'));
    fireEvent.click(networkButton('Unichain Sepolia'));
    expect(selectChain.mock.calls).toEqual([[130], [31337], [1301]]);
    expect(setChainId).not.toHaveBeenCalled();
  });

  test('every network can be selected, deployed or not, and the page follows', async () => {
    await showLive();
    fireEvent.click(networkButton('Unichain'));
    expect(networkButton('Unichain').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Applies to Unichain Mainnet (130)')).toBeTruthy();
    expect(field('LeashHook').placeholder).toBe(DEPLOYMENTS[130].leashHook);
    expect(screen.getByText('The app now reads from Unichain Mainnet.')).toBeTruthy();

    fireEvent.click(networkButton('Local Anvil'));
    expect(networkButton('Local Anvil').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Applies to Local Anvil (31337)')).toBeTruthy();
    expect(field('Node address (RPC URL)').placeholder).toBe(DEPLOYMENTS[31337].rpcUrl);
  });

  test('with no wallet connected nothing is asked of a wallet', async () => {
    await showLive();
    fireEvent.click(networkButton('Unichain'));
    fireEvent.click(networkButton('Unichain Sepolia'));
    expect(switchChain).not.toHaveBeenCalled();
    expect(clearError).toHaveBeenCalledTimes(2);
  });

  test('a connected wallet on another chain is asked to follow to a network with contracts', async () => {
    connectOn(130);
    await showLive();
    fireEvent.click(networkButton('Unichain Sepolia'));
    expect(switchChain.mock.calls).toEqual([[1301]]);
  });

  test('a connected wallet is not asked to follow to a network without contracts', async () => {
    connectOn(1301);
    await showLive();
    fireEvent.click(networkButton('Local Anvil'));
    expect(switchChain).not.toHaveBeenCalled();
  });

  test('a wallet already on the chosen chain is not asked again', async () => {
    connectOn(1301);
    await showLive();
    fireEvent.click(networkButton('Unichain Sepolia'));
    expect(switchChain).not.toHaveBeenCalled();
  });

  test('a wallet on another chain gets the switch notice while the network has contracts', async () => {
    connectOn(130);
    await show();
    expect(screen.getByText('Your wallet is on chain 130.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Switch to Unichain Sepolia' })).toBeTruthy();
  });

  test('no switch notice on a network without contracts', async () => {
    connectOn(1301);
    setChain('not-deployed');
    await show(createTestNetwork({ chainId: 130, isReady: false }));
    expect(screen.queryByText(/Your wallet is on chain/)).toBeNull();
  });
});

describe('Network settings: validation', () => {
  test('an error shows once its field was left, with the exact old message', async () => {
    await show();
    const rpc = field('Node address (RPC URL)');
    fireEvent.change(rpc, { target: { value: 'not a url' } });
    expect(screen.queryByText('Enter a valid http(s) RPC endpoint URL.')).toBeNull();
    fireEvent.blur(rpc);
    expect(screen.getByText('Enter a valid http(s) RPC endpoint URL.')).toBeTruthy();
    expect(rpc.getAttribute('aria-invalid')).toBe('true');
    const describedBy = rpc.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(describedBy)?.textContent).toContain(
      'Enter a valid http(s) RPC endpoint URL.',
    );

    fireEvent.change(rpc, { target: { value: 'ws://127.0.0.1:8545' } });
    expect(screen.getByText('RPC URL must start with http:// or https://.')).toBeTruthy();

    fireEvent.change(rpc, { target: { value: LOCAL_NODE } });
    expect(rpc.getAttribute('aria-invalid')).not.toBe('true');
  });

  test('saving with errors saves nothing, shows every error and focuses the first', async () => {
    const saveOverride = vi.fn();
    await show(createTestNetwork({ saveOverride }));
    fireEvent.change(field('Backtester'), { target: { value: '0x1234' } });
    fireEvent.change(field('Pool ID (32 bytes)'), { target: { value: '0xabcd' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save for this browser' }));

    expect(saveOverride).not.toHaveBeenCalled();
    expect(screen.getByText('Must be a valid 20-byte EVM address (0x…).')).toBeTruthy();
    expect(
      screen.getByText('PoolId must be a 32-byte hex string (0x + 64 hex chars).'),
    ).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(field('Backtester')));
    expect(screen.queryByText('Saved for this browser.')).toBeNull();
  });

  test('each address field refuses a bad address with the same message', async () => {
    await show();
    const labels = [
      'LeashHook',
      'Backtester',
      'Demo swap router',
      `Token 0 (${sepolia.demoPool.token0Symbol})`,
      `Token 1 (${sepolia.demoPool.token1Symbol})`,
      'Hold strategy',
      'TrailingRange strategy',
      'VolatilityWidth strategy',
    ];
    for (const label of labels) {
      fireEvent.change(field(label), { target: { value: 'nope' } });
      fireEvent.blur(field(label));
    }
    expect(screen.getAllByText('Must be a valid 20-byte EVM address (0x…).')).toHaveLength(8);
  });
});

describe('Network settings: save and reset', () => {
  test('save hands the form to the network, and shows what was stored', async () => {
    const saveOverride = vi.fn();
    await show(createTestNetwork({ saveOverride }));
    fireEvent.change(field('Node address (RPC URL)'), { target: { value: LOCAL_NODE } });
    fireEvent.change(field('LeashHook'), { target: { value: ` ${LOWER_ADDRESS} ` } });
    fireEvent.submit(overrideForm());

    // The form is handed over as typed; the network layer trims it before storing.
    expect(saveOverride).toHaveBeenCalledTimes(1);
    expect(saveOverride).toHaveBeenCalledWith({
      rpcUrl: LOCAL_NODE,
      leashHook: ` ${LOWER_ADDRESS} `,
    });
    expect(field('LeashHook').value).toBe(LOWER_ADDRESS);
    expect(screen.getByText('Saved for this browser.')).toBeTruthy();
    expect(screen.getByText('The app now uses your values on Unichain Sepolia.')).toBeTruthy();
  });

  test('saving an all-blank form clears the entry and says so', async () => {
    const saveOverride = vi.fn();
    await show(createTestNetwork({ saveOverride }));
    fireEvent.click(screen.getByRole('button', { name: 'Save for this browser' }));
    expect(saveOverride).toHaveBeenCalledWith({});
    expect(screen.getByText('Nothing to save.')).toBeTruthy();
  });

  test('reset clears the saved values and the form', async () => {
    const resetOverride = vi.fn();
    await show(createTestNetwork({ resetOverride }));
    fireEvent.change(field('LeashHook'), { target: { value: 'nope' } });
    fireEvent.blur(field('LeashHook'));
    fireEvent.click(screen.getByRole('button', { name: 'Reset to built-in' }));
    expect(resetOverride).toHaveBeenCalledTimes(1);
    expect(field('LeashHook').value).toBe('');
    expect(screen.queryByText('Must be a valid 20-byte EVM address (0x…).')).toBeNull();
    expect(screen.getByText('Back to the built-in deployment.')).toBeTruthy();
  });

  test('editing after a save takes the confirmation away', async () => {
    await show();
    fireEvent.change(field('LeashHook'), { target: { value: LOWER_ADDRESS } });
    fireEvent.submit(overrideForm());
    expect(screen.getByText('Saved for this browser.')).toBeTruthy();
    fireEvent.change(field('LeashHook'), { target: { value: '' } });
    expect(screen.queryByText('Saved for this browser.')).toBeNull();
  });
});

describe('Network settings: storage, end to end', () => {
  test('save writes the old key and shape; the page says custom values are in use', async () => {
    await showLive();
    fireEvent.change(field('Node address (RPC URL)'), { target: { value: LOCAL_NODE } });
    fireEvent.change(field('Backtester'), { target: { value: '   ' } });
    fireEvent.submit(overrideForm());

    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(`{"130":{"rpcUrl":"${LOCAL_NODE}"}}`);
    const card = within(effectCard());
    expect(card.getByText('Custom values in use')).toBeTruthy();
    expect(
      card.getByText(
        '1 saved value replaces the built-in deployment for Unichain Mainnet: Node address (RPC URL). Everything else is built in.',
      ),
    ).toBeTruthy();
    // The node in effect is the saved one; the placeholder is still the built-in one.
    expect(card.getByText(LOCAL_NODE)).toBeTruthy();
    expect(field('Node address (RPC URL)').placeholder).toBe(mainnetDeployment.rpcUrl);
  });

  test('reset removes the network’s entry and goes back to the built-in deployment', async () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ 130: { rpcUrl: LOCAL_NODE }, 31337: { leashHook: LOWER_ADDRESS } }),
    );
    await showLive();
    expect(field('Node address (RPC URL)').value).toBe(LOCAL_NODE);
    expect(within(effectCard()).getByText('Custom values in use')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Reset to built-in' }));
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(
      JSON.stringify({ 31337: { leashHook: LOWER_ADDRESS } }),
    );
    expect(field('Node address (RPC URL)').value).toBe('');
    expect(within(effectCard()).getByText('Built-in deployment')).toBeTruthy();
    expect(within(effectCard()).getByText(mainnetDeployment.rpcUrl)).toBeTruthy();
  });

  test('the form shows what is saved for the selected network only', async () => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ 31337: { rpcUrl: LOCAL_NODE } }));
    await showLive();
    expect(field('Node address (RPC URL)').value).toBe('');
    fireEvent.change(field('LeashHook'), { target: { value: 'unsaved' } });

    fireEvent.click(networkButton('Local Anvil'));
    expect(field('Node address (RPC URL)').value).toBe(LOCAL_NODE);
    expect(field('LeashHook').value).toBe('');

    fireEvent.click(networkButton('Unichain Sepolia'));
    expect(field('Node address (RPC URL)').value).toBe('');
    expect(field('LeashHook').value).toBe('');
  });

  test('Local Anvil becomes live only with both a hook and a pool id', async () => {
    await showLive();
    fireEvent.click(networkButton('Local Anvil'));
    expect(within(networkButton('Local Anvil')).getByText('Needs your own addresses')).toBeTruthy();

    fireEvent.change(field('LeashHook'), { target: { value: LOWER_ADDRESS } });
    fireEvent.submit(overrideForm());
    expect(within(networkButton('Local Anvil')).getByText('Needs your own addresses')).toBeTruthy();

    fireEvent.change(field('Pool ID (32 bytes)'), { target: { value: POOL_ID } });
    fireEvent.submit(overrideForm());
    expect(within(networkButton('Local Anvil')).getByText('Live · selected')).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}')).toEqual({
      31337: { leashHook: LOWER_ADDRESS, poolId: POOL_ID },
    });
  });
});
