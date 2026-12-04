import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { DEFAULT_CHAIN_ID, DEPLOYMENTS } from '../generated/deployments';

const wallet = vi.hoisted(() => ({
  state: { isConnected: false, chainId: undefined as number | undefined },
  switchChain: vi.fn<(chainId: number) => Promise<boolean>>(),
  clearError: vi.fn(),
}));

vi.mock('../wallet', () => ({
  getWalletState: () => wallet.state,
  switchChain: wallet.switchChain,
  clearError: wallet.clearError,
}));

import { getLeashState, pinPosition, pinScopeOf, resetLeashStore } from '../state';
import { NetworkProvider, useNetwork } from './useNetwork';

// These tests run the real provider on the generated manifest and assume today's deployments:
// Unichain Sepolia (1301) live and the default, mainnet (130) and Local Anvil (31337) without
// contracts. A mainnet deployment changes the default network: update the expectations then.
const STORAGE_KEY = 'leash.overrides.v1';
const HOOK = '0x00000000000000000000000000000000000000A1';
const POOL = `0x${'ab'.repeat(32)}`;

beforeEach(() => {
  window.localStorage.removeItem(STORAGE_KEY);
  resetLeashStore();
  wallet.state = { isConnected: false, chainId: undefined };
  wallet.switchChain.mockReset().mockResolvedValue(true);
  wallet.clearError.mockReset();
});

afterEach(() => {
  cleanup();
  window.localStorage.removeItem(STORAGE_KEY);
});

const mount = () => renderHook(() => useNetwork(), { wrapper: NetworkProvider });

describe('the selected network', () => {
  test('starts on the default network, whatever the wallet is on', () => {
    wallet.state = { isConnected: true, chainId: 1 };
    const { result } = mount();
    expect(DEFAULT_CHAIN_ID).toBe(1301);
    expect(result.current).toMatchObject({
      chainId: 1301,
      chainName: 'Unichain Sepolia',
      chainShortName: 'Sepolia',
      isTestnet: true,
      isReady: true,
      hasOverride: false,
      fallbackChainId: undefined,
    });
    expect(result.current.manifest).toBe(DEPLOYMENTS[1301]);
    expect(result.current.poolKey).toEqual({
      currency0: DEPLOYMENTS[1301].demoPool.currency0,
      currency1: DEPLOYMENTS[1301].demoPool.currency1,
      fee: DEPLOYMENTS[1301].demoPool.fee,
      tickSpacing: DEPLOYMENTS[1301].demoPool.tickSpacing,
      hooks: DEPLOYMENTS[1301].demoPool.hooks,
    });
    expect(result.current.chainNameOf(130)).toBe('Unichain Mainnet');
    // Nothing follows the wallet, and nothing asks it to move.
    expect(wallet.switchChain).not.toHaveBeenCalled();
  });

  test('setChainId changes the app network only (Network settings, "Use Unichain Sepolia")', () => {
    wallet.state = { isConnected: true, chainId: 1301 };
    const { result } = mount();
    act(() => result.current.setChainId(130));
    expect(result.current).toMatchObject({
      chainId: 130,
      chainName: 'Unichain Mainnet',
      isTestnet: false,
      isReady: false,
      fallbackChainId: 1301,
    });
    expect(wallet.switchChain).not.toHaveBeenCalled();
    expect(wallet.clearError).not.toHaveBeenCalled();
  });

  test('selectChain also asks a connected wallet to follow, to a live network only', () => {
    wallet.state = { isConnected: true, chainId: 1 };
    const { result } = mount();

    act(() => result.current.selectChain(130));
    expect(result.current.chainId).toBe(130);
    expect(wallet.clearError).toHaveBeenCalledTimes(1);
    // Mainnet has no contracts yet: the wallet is left where it is.
    expect(wallet.switchChain).not.toHaveBeenCalled();

    act(() => result.current.selectChain(1301));
    expect(result.current.chainId).toBe(1301);
    expect(wallet.switchChain.mock.calls).toEqual([[1301]]);
  });

  test('selectChain leaves the wallet alone when it is already there, or not connected', () => {
    wallet.state = { isConnected: true, chainId: 1301 };
    const { result } = mount();
    act(() => result.current.selectChain(1301));
    wallet.state = { isConnected: false, chainId: undefined };
    act(() => result.current.selectChain(1301));
    expect(wallet.switchChain).not.toHaveBeenCalled();
  });

  test('which networks are live', () => {
    const { result } = mount();
    expect(result.current.isChainDeployed(1301)).toBe(true);
    expect(result.current.isChainDeployed(130)).toBe(false);
    expect(result.current.isChainDeployed(31337)).toBe(false);
  });

  test('useNetwork outside the provider says what is missing', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderHook(() => useNetwork())).toThrow('<NetworkProvider>');
    error.mockRestore();
  });
});

describe('overrides', () => {
  test('saved under the old key in the old shape, for the selected network', () => {
    const { result } = mount();
    act(() => result.current.setChainId(31337));
    expect(result.current.isReady).toBe(false);

    act(() =>
      result.current.saveOverride({
        rpcUrl: ' http://127.0.0.1:9545 ',
        leashHook: HOOK,
        poolId: POOL,
        hold: '',
      }),
    );
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null')).toEqual({
      '31337': { rpcUrl: 'http://127.0.0.1:9545', leashHook: HOOK, poolId: POOL },
    });
    expect(result.current).toMatchObject({ hasOverride: true, isReady: true });
    expect(result.current.manifest).toMatchObject({
      rpcUrl: 'http://127.0.0.1:9545',
      leashHook: HOOK,
    });
    expect(result.current.manifest.demoPool).toMatchObject({ poolId: POOL, hooks: HOOK });
    expect(result.current.baseManifest).toBe(DEPLOYMENTS[31337]);
    expect(result.current.isChainDeployed(31337)).toBe(true);

    act(() => result.current.resetOverride());
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null')).toEqual({});
    expect(result.current).toMatchObject({ hasOverride: false, isReady: false });
  });

  test('read once at start-up', () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ '1301': { rpcUrl: 'http://node.test' } }),
    );
    const { result } = mount();
    expect(result.current.manifest.rpcUrl).toBe('http://node.test');
    expect(result.current.hasOverride).toBe(true);
    expect(result.current.manifest.leashHook).toBe(DEPLOYMENTS[1301].leashHook);
  });

  test('the selected network itself is not stored', () => {
    const first = mount();
    act(() => first.result.current.setChainId(130));
    first.unmount();
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(mount().result.current.chainId).toBe(1301);
  });
});

describe('pinned positions', () => {
  test('are dropped for good when the network changes', () => {
    const { result } = mount();
    const scope = pinScopeOf(result.current.manifest);
    act(() => pinPosition(scope, 3n));
    expect(getLeashState().pinnedIds).toEqual([3n]);

    act(() => result.current.setChainId(130));
    expect(getLeashState().pinnedIds).toEqual([]);
    act(() => result.current.setChainId(1301));
    expect(getLeashState().pinnedIds).toEqual([]);
  });

  test('are dropped when an override changes the hook, kept when it changes the node only', () => {
    const { result } = mount();
    act(() => pinPosition(pinScopeOf(result.current.manifest), 3n));
    act(() => result.current.saveOverride({ rpcUrl: 'http://node.test' }));
    expect(getLeashState().pinnedIds).toEqual([3n]);
    act(() => result.current.saveOverride({ leashHook: HOOK }));
    expect(getLeashState().pinnedIds).toEqual([]);
  });
});
