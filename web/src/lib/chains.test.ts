import { describe, expect, test } from 'vitest';
import type { SupportedChainId } from '../generated/deployments';
import {
  CHAIN_FULL_LABELS,
  CHAIN_SHORT_LABELS,
  getChainById,
  isTestnetChain,
  isUnichainChain,
  quickSwitchChains,
} from './chains';

const deployedOn =
  (...ids: SupportedChainId[]) =>
  (id: SupportedChainId) =>
    ids.includes(id);

describe('names', () => {
  test('the old header labels', () => {
    expect(CHAIN_FULL_LABELS).toEqual({
      130: 'Unichain Mainnet',
      1301: 'Unichain Sepolia',
      31337: 'Local Anvil',
    });
    expect(CHAIN_SHORT_LABELS).toEqual({ 130: 'Unichain', 1301: 'Sepolia', 31337: 'Anvil' });
  });

  test('which networks only hold demo tokens', () => {
    expect(isTestnetChain(130)).toBe(false);
    expect(isTestnetChain(1301)).toBe(true);
    expect(isTestnetChain(31337)).toBe(true);
    expect(isUnichainChain(130)).toBe(true);
    expect(isUnichainChain(1301)).toBe(true);
    expect(isUnichainChain(31337)).toBe(false);
  });

  test('the chain definitions the wallet is given', () => {
    expect(getChainById(130).name).toBe('Unichain');
    expect(getChainById(1301).name).toBe('Unichain Sepolia');
    expect(getChainById(31337).name).toBe('Local Anvil');
  });
});

describe('quick network switcher (the old header rules)', () => {
  test('today: Sepolia live, mainnet pending, Anvil hidden', () => {
    expect(quickSwitchChains(1301, deployedOn(1301))).toEqual([
      { id: 130, deployed: false, selected: false, pending: true },
      { id: 1301, deployed: true, selected: true, pending: false },
    ]);
  });

  test('Anvil shows up once it has contracts, or while it is the selection', () => {
    expect(quickSwitchChains(1301, deployedOn(1301, 31337)).map((chain) => chain.id)).toEqual([
      130, 1301, 31337,
    ]);
    expect(quickSwitchChains(31337, deployedOn(1301))).toEqual([
      { id: 130, deployed: false, selected: false, pending: true },
      { id: 1301, deployed: true, selected: false, pending: false },
      { id: 31337, deployed: false, selected: true, pending: false },
    ]);
  });

  test('mainnet is not pending once deployed, or while it is the selection', () => {
    expect(quickSwitchChains(1301, deployedOn(130, 1301))[0]).toEqual({
      id: 130,
      deployed: true,
      selected: false,
      pending: false,
    });
    expect(quickSwitchChains(130, deployedOn(1301))[0]).toEqual({
      id: 130,
      deployed: false,
      selected: true,
      pending: false,
    });
  });
});
