import { decodeFunctionData, encodeFunctionData } from 'viem';
import { describe, expect, test, vi } from 'vitest';
import type { ContractCall, TxStep } from '../../data';
import { leashHookAbi } from '../../generated/abis';
import { DEPLOYMENTS, type DeploymentManifest } from '../../generated/deployments';
import { STRATEGY_ORDER } from '../../lib/strategies';
import {
  autoRebalanceRun,
  claimActionKey,
  claimRun,
  guardrailsRun,
  isActionOnPosition,
  migrateRun,
  type PositionRun,
  parsePositionActionKey,
  pokeRun,
  positionActionKey,
  withdrawRun,
} from './positionSteps';

// The builders never touch a wallet; the runner's module graph would otherwise load one.
vi.mock('../../wallet', () => ({
  writeContract: vi.fn(),
  switchChain: vi.fn(),
  getWalletState: vi.fn(),
  subscribeWallet: vi.fn(),
  useWallet: vi.fn(),
}));

const manifest: DeploymentManifest = DEPLOYMENTS[1301];
const ID = 41n;

/** The one write of a run, checked for everything the old `runTx` table fixes. */
function onlyCall(run: PositionRun): ContractCall {
  expect(run.steps).toHaveLength(1);
  const step = run.steps[0] as TxStep;
  // No skip condition: these writes were never conditional.
  expect(step.when).toBeUndefined();
  // Built up front, not at send time: nothing is read or estimated first.
  expect(typeof step.call).toBe('object');
  const call = step.call as ContractCall;
  // Always LeashHook from the manifest, never a value, never a gas override.
  expect(call.address).toBe(manifest.leashHook);
  expect(call.value).toBeUndefined();
  expect(call.gas).toBeUndefined();
  return call;
}

/** Encodes against the real ABI (a wrong type or order throws) and decodes it back. */
function roundTrip(call: ContractCall) {
  const data = encodeFunctionData({
    abi: leashHookAbi,
    functionName: call.functionName as never,
    args: call.args as never,
  });
  return decodeFunctionData({ abi: leashHookAbi, data });
}

describe('position write builders (legacy W9 to W14)', () => {
  test('W9 Rebalance now: poke(id)', () => {
    const run = pokeRun(manifest, ID);
    const call = onlyCall(run);
    expect(run.key).toBe('poke-41');
    expect(call.functionName).toBe('poke');
    expect(call.args).toEqual([ID]);
    expect(roundTrip(call)).toEqual({ functionName: 'poke', args: [ID] });
    expect(run.invalidate).toBeUndefined(); // default 'all': positions, fees and the rest
  });

  test('W10 autopilot: setAutoRebalance(id, !current)', () => {
    const pause = autoRebalanceRun(manifest, { id: ID, autoRebalance: true });
    const pauseCall = onlyCall(pause);
    expect(pause.key).toBe('auto-41');
    expect(pauseCall.functionName).toBe('setAutoRebalance');
    expect(pauseCall.args).toEqual([ID, false]);
    expect(roundTrip(pauseCall)).toEqual({ functionName: 'setAutoRebalance', args: [ID, false] });
    expect(pause.steps[0]?.label).toBe('Pause autopilot for position #41');

    const resume = autoRebalanceRun(manifest, { id: ID, autoRebalance: false });
    expect(onlyCall(resume).args).toEqual([ID, true]);
    expect(resume.steps[0]?.label).toBe('Turn on autopilot for position #41');
  });

  test('W11 guardrails: setGuardrails(id, the six plain numbers in ABI order)', () => {
    const rails = {
      minWidth: 180,
      maxWidth: 900,
      maxDrift: 300,
      maxMovesPerDay: 5,
      minDeployedBps: 3_500,
      maxTwapDeviation: 250,
    };
    const run = guardrailsRun(manifest, ID, rails);
    const call = onlyCall(run);
    expect(run.key).toBe('rails-41');
    expect(call.functionName).toBe('setGuardrails');
    expect(call.args).toEqual([ID, rails]);
    // Basis points and ticks go out as they are: no scaling on the way.
    expect(roundTrip(call)).toEqual({ functionName: 'setGuardrails', args: [ID, rails] });
  });

  test('W11 guardrails: only the six rule fields are sent', () => {
    const noisy = {
      minWidth: 60,
      maxWidth: 120,
      maxDrift: 0,
      maxMovesPerDay: 0,
      minDeployedBps: 0,
      maxTwapDeviation: 0,
      extra: 1,
    };
    const call = onlyCall(guardrailsRun(manifest, ID, noisy));
    expect(Object.keys(call.args[1] as object)).toEqual([
      'minWidth',
      'maxWidth',
      'maxDrift',
      'maxMovesPerDay',
      'minDeployedBps',
      'maxTwapDeviation',
    ]);
  });

  test.each(STRATEGY_ORDER)('W12 switch strategy: migrate(id, manifest.strategies.%s)', (key) => {
    const run = migrateRun(manifest, ID, key);
    if (run === null) throw new Error('the testnet manifest has every strategy');
    const call = onlyCall(run);
    expect(run.key).toBe('migrate-41');
    expect(call.functionName).toBe('migrate');
    expect(call.args).toEqual([ID, manifest.strategies[key]]);
    expect(roundTrip(call)).toEqual({
      functionName: 'migrate',
      args: [ID, manifest.strategies[key]],
    });
  });

  test('W12 switch strategy: nothing is built when the network has no such strategy', () => {
    // Local Anvil has no deployed contracts by default: every strategy address is zero.
    expect(migrateRun(DEPLOYMENTS[31337], ID, 'trailing')).toBeNull();
  });

  test('W13 withdraw: withdraw(id)', () => {
    const run = withdrawRun(manifest, ID);
    const call = onlyCall(run);
    expect(run.key).toBe('withdraw-41');
    expect(call.functionName).toBe('withdraw');
    expect(call.args).toEqual([ID]);
    expect(roundTrip(call)).toEqual({ functionName: 'withdraw', args: [ID] });
  });

  test('W14 claim: claim(currency) for each pool currency', () => {
    const { currency0, currency1, token0Symbol, token1Symbol } = manifest.demoPool;
    const first = claimRun(manifest, currency0, token0Symbol);
    const firstCall = onlyCall(first);
    expect(first.key).toBe(`claim-${token0Symbol}`);
    expect(firstCall.functionName).toBe('claim');
    expect(firstCall.args).toEqual([currency0]);
    expect(roundTrip(firstCall)).toEqual({ functionName: 'claim', args: [currency0] });

    const second = claimRun(manifest, currency1, token1Symbol);
    expect(second.key).toBe(`claim-${token1Symbol}`);
    expect(onlyCall(second).args).toEqual([currency1]);
  });

  test('every run names what happened for the toast and the success notice', () => {
    expect(pokeRun(manifest, ID).successMessage).toBe('Position #41 was rebalanced.');
    expect(withdrawRun(manifest, ID).successMessage).toBe(
      'Position #41 was withdrawn to your wallet.',
    );
    expect(migrateRun(manifest, ID, 'volatility')?.successMessage).toBe(
      'Position #41 now runs VolatilityWidth.',
    );
  });
});

describe('runner keys', () => {
  test('keys are the old busy keys', () => {
    expect(positionActionKey('poke', 12n)).toBe('poke-12');
    expect(positionActionKey('auto', 12n)).toBe('auto-12');
    expect(positionActionKey('rails', 12n)).toBe('rails-12');
    expect(positionActionKey('migrate', 12n)).toBe('migrate-12');
    expect(positionActionKey('withdraw', 12n)).toBe('withdraw-12');
    expect(claimActionKey('LETH')).toBe('claim-LETH');
  });

  test('a key is read back into its action and subject', () => {
    expect(parsePositionActionKey('poke-12')).toEqual({ kind: 'poke', subject: '12' });
    expect(parsePositionActionKey('claim-LETH')).toEqual({ kind: 'claim', subject: 'LETH' });
    expect(parsePositionActionKey('swap-120')).toBeNull();
    expect(parsePositionActionKey(null)).toBeNull();
    expect(parsePositionActionKey('poke')).toBeNull();
  });

  test('a run belongs to one position only', () => {
    expect(isActionOnPosition('poke-12', 12n)).toBe(true);
    expect(isActionOnPosition('rails-12', 12n)).toBe(true);
    expect(isActionOnPosition('poke-12', 1n)).toBe(false);
    expect(isActionOnPosition('poke-121', 12n)).toBe(false);
    expect(isActionOnPosition('claim-12', 12n)).toBe(false);
    expect(isActionOnPosition(null, 12n)).toBe(false);
  });
});
