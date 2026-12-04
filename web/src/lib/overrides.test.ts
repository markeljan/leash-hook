import { afterEach, describe, expect, test } from 'vitest';
import { DEPLOYMENTS, SUPPORTED_CHAIN_IDS } from '../generated/deployments';
import {
  applyOverride,
  CHAIN_OVERRIDE_KEYS,
  type ChainOverride,
  chainOverrideEffect,
  clearChainOverride,
  isChainOverrideApplied,
  loadOverrides,
  sanitizeChainOverride,
  saveChainOverride,
  validateChainOverride,
} from './overrides';

const sepolia = DEPLOYMENTS[1301];
const anvil = DEPLOYMENTS[31337];

/** Valid by the old rules: viem accepts an all-lowercase address. */
const LOWER_ADDRESS = `0x${'ab'.repeat(20)}`;
const POOL_ID = `0x${'cd'.repeat(32)}`;
const STORAGE_KEY = 'leash.overrides.v1';

afterEach(() => {
  window.localStorage.clear();
});

// legacy-contract-calls.md E.7
describe('validation keeps the old rules and the exact old messages', () => {
  test('blank is always valid', () => {
    expect(validateChainOverride({})).toEqual({});
    expect(validateChainOverride({ rpcUrl: '  ', leashHook: '', poolId: ' ' })).toEqual({});
  });

  test('node address', () => {
    expect(validateChainOverride({ rpcUrl: 'not a url' }).rpcUrl).toBe(
      'Enter a valid http(s) RPC endpoint URL.',
    );
    expect(validateChainOverride({ rpcUrl: 'ws://127.0.0.1:8545' }).rpcUrl).toBe(
      'RPC URL must start with http:// or https://.',
    );
    expect(validateChainOverride({ rpcUrl: ' http://127.0.0.1:8545 ' })).toEqual({});
    expect(validateChainOverride({ rpcUrl: sepolia.rpcUrl })).toEqual({});
  });

  test('pool id', () => {
    const message = 'PoolId must be a 32-byte hex string (0x + 64 hex chars).';
    expect(validateChainOverride({ poolId: '0x1234' }).poolId).toBe(message);
    expect(validateChainOverride({ poolId: `${POOL_ID}00` }).poolId).toBe(message);
    expect(validateChainOverride({ poolId: `0x${'zz'.repeat(32)}` }).poolId).toBe(message);
    expect(validateChainOverride({ poolId: POOL_ID })).toEqual({});
  });

  test('each of the eight addresses, checksum-strict', () => {
    const message = 'Must be a valid 20-byte EVM address (0x…).';
    const keys = [
      'leashHook',
      'backtester',
      'swapRouter',
      'currency0',
      'currency1',
      'hold',
      'trailing',
      'volatility',
    ] as const;
    // A real checksummed address with the case of one letter flipped fails the checksum.
    const hook = sepolia.leashHook;
    const index = [...hook].findIndex((char, at) => at > 1 && /[a-fA-F]/.test(char));
    const letter = hook.charAt(index);
    const flipped = letter === letter.toLowerCase() ? letter.toUpperCase() : letter.toLowerCase();
    const badChecksum = `${hook.slice(0, index)}${flipped}${hook.slice(index + 1)}`;
    for (const key of keys) {
      expect(validateChainOverride({ [key]: '0x1234' })[key]).toBe(message);
      expect(validateChainOverride({ [key]: badChecksum })[key]).toBe(message);
      expect(validateChainOverride({ [key]: LOWER_ADDRESS })).toEqual({});
      expect(validateChainOverride({ [key]: hook })).toEqual({});
    }
  });
});

describe('storage keeps the old key and shape', () => {
  test('saves trimmed, non-blank values under the chain id', () => {
    saveChainOverride(1301, { rpcUrl: ' http://127.0.0.1:8545 ', leashHook: '', poolId: '  ' });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(
      '{"1301":{"rpcUrl":"http://127.0.0.1:8545"}}',
    );
  });

  test('keeps other networks, and removes a network whose form is all blank', () => {
    saveChainOverride(31337, { leashHook: LOWER_ADDRESS, poolId: POOL_ID });
    saveChainOverride(1301, { rpcUrl: 'http://127.0.0.1:8545' });
    expect(loadOverrides()).toEqual({
      1301: { rpcUrl: 'http://127.0.0.1:8545' },
      31337: { leashHook: LOWER_ADDRESS, poolId: POOL_ID },
    });
    saveChainOverride(1301, { rpcUrl: '' });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe(
      JSON.stringify({ 31337: { leashHook: LOWER_ADDRESS, poolId: POOL_ID } }),
    );
  });

  test('reset removes only that network', () => {
    saveChainOverride(31337, { leashHook: LOWER_ADDRESS });
    saveChainOverride(1301, { rpcUrl: 'http://127.0.0.1:8545' });
    clearChainOverride(1301);
    expect(loadOverrides()).toEqual({ 31337: { leashHook: LOWER_ADDRESS } });
  });

  test('unreadable storage is read as nothing saved', () => {
    window.localStorage.setItem(STORAGE_KEY, '{not json');
    expect(loadOverrides()).toEqual({});
    window.localStorage.setItem(STORAGE_KEY, '7');
    expect(loadOverrides()).toEqual({});
  });

  test('a hand-edited value keeps its strings and loses everything that could throw', () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      '{"1301":{"rpcUrl":7,"leashHook":null,"poolId":"0xabc"},"130":"x","31337":[1],"1":null}',
    );
    const loaded = loadOverrides();
    expect(loaded).toEqual({ 1301: { poolId: '0xabc' } });
    for (const chainId of SUPPORTED_CHAIN_IDS) {
      expect(() => applyOverride(DEPLOYMENTS[chainId], loaded[chainId])).not.toThrow();
    }
    window.localStorage.setItem(STORAGE_KEY, '[{"rpcUrl":"http://127.0.0.1:8545"}]');
    expect(loadOverrides()).toEqual({});
  });
});

describe('sanitizeChainOverride', () => {
  test('trims, and drops blank and missing values', () => {
    expect(
      sanitizeChainOverride({
        rpcUrl: ' http://127.0.0.1:8545 ',
        leashHook: '',
        poolId: '   ',
        hold: undefined,
      }),
    ).toEqual({ rpcUrl: 'http://127.0.0.1:8545' });
    expect(sanitizeChainOverride({})).toEqual({});
  });
});

/** What a manifest holds for each override key. */
function manifestValues(manifest: typeof sepolia): Record<keyof ChainOverride, string> {
  return {
    rpcUrl: manifest.rpcUrl,
    leashHook: manifest.leashHook,
    backtester: manifest.backtester,
    swapRouter: manifest.swapRouter,
    poolId: manifest.demoPool.poolId,
    currency0: manifest.demoPool.currency0,
    currency1: manifest.demoPool.currency1,
    hold: manifest.strategies.hold,
    trailing: manifest.strategies.trailing,
    volatility: manifest.strategies.volatility,
  };
}

/** The keys whose value in the manifest that is built differs from the built-in one. */
function changedKeys(base: typeof sepolia, override: ChainOverride): string[] {
  const before = manifestValues(base);
  const after = manifestValues(applyOverride(base, override));
  return CHAIN_OVERRIDE_KEYS.filter((key) => before[key] !== after[key]);
}

describe('chainOverrideEffect: which saved values are in effect', () => {
  test('the keys are the form’s ten, in its order', () => {
    expect(CHAIN_OVERRIDE_KEYS).toEqual([
      'rpcUrl',
      'leashHook',
      'backtester',
      'swapRouter',
      'poolId',
      'currency0',
      'currency1',
      'hold',
      'trailing',
      'volatility',
    ]);
  });

  test('nothing saved, or only blanks: nothing is applied', () => {
    for (const override of [undefined, {}, { rpcUrl: '  ' }, { leashHook: '', poolId: ' ' }]) {
      expect(chainOverrideEffect(override)).toEqual({ applied: [], ignored: [] });
      expect(isChainOverrideApplied(override)).toBe(false);
    }
  });

  test('valid values are applied, in form order, and the manifest agrees', () => {
    const override: ChainOverride = {
      trailing: LOWER_ADDRESS,
      rpcUrl: 'http://127.0.0.1:8545',
      poolId: POOL_ID,
    };
    expect(chainOverrideEffect(override)).toEqual({
      applied: ['rpcUrl', 'poolId', 'trailing'],
      ignored: [],
    });
    expect(chainOverrideEffect(override).applied).toEqual(changedKeys(sepolia, override));
    expect(isChainOverrideApplied(override)).toBe(true);
  });

  test('every key on its own: applied exactly when the manifest that is built changes', () => {
    const good: Record<keyof ChainOverride, string> = {
      // No built-in manifest uses this node (Local Anvil's is http://127.0.0.1:8545).
      rpcUrl: 'http://node.invalid:9999',
      leashHook: LOWER_ADDRESS,
      backtester: LOWER_ADDRESS,
      swapRouter: LOWER_ADDRESS,
      poolId: POOL_ID,
      currency0: LOWER_ADDRESS,
      currency1: LOWER_ADDRESS,
      hold: LOWER_ADDRESS,
      trailing: LOWER_ADDRESS,
      volatility: LOWER_ADDRESS,
    };
    for (const base of SUPPORTED_CHAIN_IDS.map((id) => DEPLOYMENTS[id])) {
      for (const key of CHAIN_OVERRIDE_KEYS) {
        const valid: ChainOverride = { [key]: ` ${good[key]} ` };
        expect(chainOverrideEffect(valid)).toEqual({ applied: [key], ignored: [] });
        expect(changedKeys(base, valid)).toEqual([key]);

        if (key === 'rpcUrl') continue;
        const invalid: ChainOverride = { [key]: '0x1234' };
        expect(chainOverrideEffect(invalid)).toEqual({ applied: [], ignored: [key] });
        expect(changedKeys(base, invalid)).toEqual([]);
        expect(isChainOverrideApplied(invalid)).toBe(false);
      }
    }
  });

  test('a mix: the valid ones are applied, the others are named as ignored', () => {
    const override: ChainOverride = { leashHook: '0x1234', poolId: '0xabcd', hold: LOWER_ADDRESS };
    expect(chainOverrideEffect(override)).toEqual({
      applied: ['hold'],
      ignored: ['leashHook', 'poolId'],
    });
    expect(changedKeys(sepolia, override)).toEqual(['hold']);
  });

  test('a node address is used whenever it is not blank, as the manifest does', () => {
    const override: ChainOverride = { rpcUrl: 'not a url' };
    expect(chainOverrideEffect(override).applied).toEqual(['rpcUrl']);
    expect(applyOverride(sepolia, override).rpcUrl).toBe('not a url');
  });

  test('a saved value equal to the built-in one still counts as saved and in use', () => {
    expect(isChainOverrideApplied({ rpcUrl: sepolia.rpcUrl })).toBe(true);
  });

  test('a value in storage that is not a string counts as not saved', () => {
    const tampered = { rpcUrl: 7, leashHook: null } as unknown as ChainOverride;
    expect(chainOverrideEffect(tampered)).toEqual({ applied: [], ignored: [] });
  });
});

describe('applyOverride', () => {
  test('no override is the built-in manifest itself', () => {
    expect(applyOverride(sepolia)).toBe(sepolia);
    expect(applyOverride(sepolia, {})).toEqual(sepolia);
  });

  test('a hook and a pool id together make an undeployed network ready; one alone does not', () => {
    expect(anvil.deployed).toBe(false);
    expect(applyOverride(anvil, { leashHook: LOWER_ADDRESS }).deployed).toBe(false);
    expect(applyOverride(anvil, { poolId: POOL_ID }).deployed).toBe(false);
    const both = applyOverride(anvil, { leashHook: LOWER_ADDRESS, poolId: POOL_ID });
    expect(both.deployed).toBe(true);
    // The pool key's hook follows the hook address.
    expect(both.demoPool.hooks).toBe(LOWER_ADDRESS);
  });
});
