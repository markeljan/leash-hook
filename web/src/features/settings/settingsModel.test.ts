import { describe, expect, test } from 'vitest';
import { DEPLOYMENTS, SUPPORTED_CHAIN_IDS } from '../../generated/deployments';
import { applyOverride, CHAIN_OVERRIDE_KEYS, type ChainOverride } from '../../lib/overrides';
import {
  describeOverrideEffect,
  effectSentences,
  joinLabels,
  networkCardChips,
  networkCardDescription,
  networkCardTitle,
  OVERRIDE_KEYS,
  overrideFields,
  saveOutcomeOf,
} from './settingsModel';

const sepolia = DEPLOYMENTS[1301];
const mainnet = DEPLOYMENTS[130];
const anvil = DEPLOYMENTS[31337];

/** Valid by the old rules: viem accepts an all-lowercase address. */
const LOWER_ADDRESS = `0x${'ab'.repeat(20)}`;
const POOL_ID = `0x${'cd'.repeat(32)}`;

// The validation messages (E.7) and the storage shape (D.3) are pinned next to the library,
// in src/lib/overrides.test.ts.

describe('the ten override fields', () => {
  test('are the old form’s keys in the old order', () => {
    // The form and the library list the same keys in the same order.
    expect(OVERRIDE_KEYS).toEqual([...CHAIN_OVERRIDE_KEYS]);
    expect(OVERRIDE_KEYS).toEqual([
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

  test('carry the redesign’s labels, with the token symbols of the manifest', () => {
    expect(overrideFields(sepolia).map((field) => field.label)).toEqual([
      'Node address (RPC URL)',
      'LeashHook',
      'Backtester',
      'Demo swap router',
      'Pool ID (32 bytes)',
      `Token 0 (${sepolia.demoPool.token0Symbol})`,
      `Token 1 (${sepolia.demoPool.token1Symbol})`,
      'Hold strategy',
      'TrailingRange strategy',
      'VolatilityWidth strategy',
    ]);
  });

  test('show the built-in manifest as placeholders, for every network', () => {
    for (const id of SUPPORTED_CHAIN_IDS) {
      const base = DEPLOYMENTS[id];
      expect(overrideFields(base).map((field) => field.placeholder)).toEqual([
        base.rpcUrl,
        base.leashHook,
        base.backtester,
        base.swapRouter,
        base.demoPool.poolId,
        base.demoPool.currency0,
        base.demoPool.currency1,
        base.strategies.hold,
        base.strategies.trailing,
        base.strategies.volatility,
      ]);
    }
  });

  test('only the node address is a url input and only the pool id spans the row', () => {
    const fields = overrideFields(sepolia);
    expect(fields.filter((field) => field.type === 'url').map((field) => field.key)).toEqual([
      'rpcUrl',
    ]);
    expect(fields.filter((field) => field.wide).map((field) => field.key)).toEqual(['poolId']);
  });
});

describe('saveOutcomeOf', () => {
  test('a form with a value is saved, an all-blank form clears the entry', () => {
    expect(saveOutcomeOf({ rpcUrl: 'http://127.0.0.1:8545' })).toBe('saved');
    expect(saveOutcomeOf({})).toBe('cleared');
    expect(saveOutcomeOf({ rpcUrl: '   ', leashHook: '' })).toBe('cleared');
  });
});

describe('describeOverrideEffect', () => {
  /** Labels of the fields whose value in the built manifest differs from the built-in one. */
  function changedLabels(base: typeof sepolia, override: ChainOverride): string[] {
    const before = overrideFields(base);
    const after = overrideFields(applyOverride(base, override));
    return before
      .filter((field, at) => field.placeholder !== after[at]?.placeholder)
      .map((field) => field.label);
  }

  test('nothing saved is the built-in deployment', () => {
    expect(describeOverrideEffect(undefined, sepolia)).toEqual({
      source: 'built-in',
      applied: [],
      ignored: [],
    });
    expect(describeOverrideEffect({}, sepolia).source).toBe('built-in');
    expect(describeOverrideEffect({ rpcUrl: '  ' }, sepolia).source).toBe('built-in');
  });

  test('names the saved values in form order, and agrees with the manifest that is built', () => {
    const override: ChainOverride = {
      trailing: LOWER_ADDRESS,
      rpcUrl: 'http://127.0.0.1:8545',
      poolId: POOL_ID,
    };
    const effect = describeOverrideEffect(override, sepolia);
    expect(effect).toEqual({
      source: 'overridden',
      applied: ['Node address (RPC URL)', 'Pool ID (32 bytes)', 'TrailingRange strategy'],
      ignored: [],
    });
    expect(effect.applied).toEqual(changedLabels(sepolia, override));
  });

  test('an address or pool id that is not valid loses to the built-in value', () => {
    const override: ChainOverride = { leashHook: '0x1234', poolId: '0xabcd', hold: LOWER_ADDRESS };
    const effect = describeOverrideEffect(override, sepolia);
    expect(effect).toEqual({
      source: 'overridden',
      applied: ['Hold strategy'],
      ignored: ['LeashHook', 'Pool ID (32 bytes)'],
    });
    expect(effect.applied).toEqual(changedLabels(sepolia, override));
    expect(describeOverrideEffect({ leashHook: '0x1234' }, sepolia).source).toBe('built-in');
  });

  test('a node address is used whenever it is not blank, as the manifest does', () => {
    const override: ChainOverride = { rpcUrl: 'not a url' };
    expect(describeOverrideEffect(override, sepolia).applied).toEqual(['Node address (RPC URL)']);
    expect(applyOverride(sepolia, override).rpcUrl).toBe('not a url');
  });

  test('survives a value in storage that is not a string', () => {
    const tampered = { rpcUrl: 7, leashHook: null } as unknown as ChainOverride;
    expect(describeOverrideEffect(tampered, sepolia).source).toBe('built-in');
  });
});

describe('effectSentences', () => {
  test('built-in', () => {
    expect(
      effectSentences({ source: 'built-in', applied: [], ignored: [] }, 'Local Anvil'),
    ).toEqual([
      'The app is using the built-in deployment for Local Anvil. Nothing is saved for it in this browser.',
    ]);
  });

  test('one and several saved values', () => {
    expect(
      effectSentences({ source: 'overridden', applied: ['LeashHook'], ignored: [] }, 'Local Anvil'),
    ).toEqual([
      '1 saved value replaces the built-in deployment for Local Anvil: LeashHook. Everything else is built in.',
    ]);
    expect(
      effectSentences(
        {
          source: 'overridden',
          applied: ['LeashHook', 'Backtester', 'Hold strategy'],
          ignored: [],
        },
        'Local Anvil',
      ),
    ).toEqual([
      '3 saved values replace the built-in deployment for Local Anvil: LeashHook, Backtester and Hold strategy. Everything else is built in.',
    ]);
  });

  test('says which saved values are not used', () => {
    expect(
      effectSentences({ source: 'built-in', applied: [], ignored: ['LeashHook'] }, 'Local Anvil'),
    ).toEqual([
      'The app is using the built-in deployment for Local Anvil.',
      'Saved but not valid, so the built-in value is used: LeashHook.',
    ]);
  });

  test('joinLabels', () => {
    expect(joinLabels([])).toBe('');
    expect(joinLabels(['A'])).toBe('A');
    expect(joinLabels(['A', 'B'])).toBe('A and B');
    expect(joinLabels(['A', 'B', 'C'])).toBe('A, B and C');
  });
});

describe('network cards', () => {
  test('the three states drawn on the artboard', () => {
    expect(networkCardChips({ chainId: 1301, selected: true, deployed: true })).toEqual([
      { tone: 'ink', label: 'Live · selected', dot: 'lime' },
    ]);
    expect(networkCardChips({ chainId: 130, selected: false, deployed: false })).toEqual([
      { tone: 'warning', label: 'Not deployed yet' },
    ]);
    expect(networkCardChips({ chainId: 31337, selected: false, deployed: false })).toEqual([
      { tone: 'neutral', label: 'Needs your own addresses' },
    ]);
  });

  test('the states the artboard does not draw', () => {
    expect(networkCardChips({ chainId: 1301, selected: false, deployed: true })).toEqual([
      { tone: 'positive', label: 'Live', dot: 'current' },
    ]);
    expect(networkCardChips({ chainId: 130, selected: true, deployed: false })).toEqual([
      { tone: 'ink', label: 'Selected' },
      { tone: 'warning', label: 'Not deployed yet' },
    ]);
    expect(networkCardChips({ chainId: 31337, selected: true, deployed: false })).toEqual([
      { tone: 'ink', label: 'Selected' },
      { tone: 'neutral', label: 'Needs your own addresses' },
    ]);
    expect(networkCardChips({ chainId: 31337, selected: true, deployed: true })).toEqual([
      { tone: 'ink', label: 'Live · selected', dot: 'lime' },
    ]);
    expect(
      networkCardChips({ chainId: 1301, selected: true, deployed: true, offline: true }),
    ).toEqual([
      { tone: 'ink', label: 'Selected' },
      { tone: 'negative', label: 'Network offline', dot: 'current' },
    ]);
  });

  test('titles are the chains’ own names', () => {
    expect(SUPPORTED_CHAIN_IDS.map(networkCardTitle)).toEqual([
      'Unichain',
      'Unichain Sepolia',
      'Local Anvil',
    ]);
  });

  test('descriptions', () => {
    expect(networkCardDescription(mainnet, false)).toBe(
      'Mainnet. Scripts and fork tests are verified and ready to deploy.',
    );
    expect(networkCardDescription(mainnet, true)).toBe('Mainnet.');
    expect(networkCardDescription(sepolia, true)).toBe(
      `Testnet with a seeded ${sepolia.demoPool.token0Symbol} / ${sepolia.demoPool.token1Symbol} demo pool.`,
    );
    expect(networkCardDescription(anvil, false)).toBe(
      'A node on your own machine, for developers.',
    );
  });
});

describe('an override makes an undeployed network ready only with a hook and a pool id', () => {
  test('hook only is not enough; both are; the pool key follows the hook', () => {
    expect(applyOverride(anvil, { leashHook: LOWER_ADDRESS }).deployed).toBe(false);
    expect(applyOverride(anvil, { poolId: POOL_ID }).deployed).toBe(false);
    const both = applyOverride(anvil, { leashHook: LOWER_ADDRESS, poolId: POOL_ID });
    expect(both.deployed).toBe(true);
    expect(both.demoPool.hooks).toBe(LOWER_ADDRESS);
  });
});
