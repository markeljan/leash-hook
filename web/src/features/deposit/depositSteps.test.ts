import {
  type Address,
  encodeFunctionData,
  maxUint256,
  type PublicClient,
  parseAbi,
  parseUnits,
  zeroAddress,
} from 'viem';
import { describe, expect, test } from 'vitest';
import type { ContractCall, TxStep, TxStepContext } from '../../data';
import { DEPLOYMENTS, type DeploymentManifest } from '../../generated/deployments';
import type { PoolKeyStruct } from '../../hooks/useActiveNetwork';
import { DEFAULT_GUARDRAILS } from '../../lib/guardrails';
import {
  approveWrite,
  type DepositRequest,
  depositSteps,
  depositWalletLabels,
  depositWrite,
  planDeposit,
} from './depositSteps';
import { DEFAULT_DEPOSIT_FORM, type DepositFormState } from './model';

/**
 * The acceptance table of the old form (legacy-contract-calls.md A.3, writes W3 to W5), typed
 * out here on its own so the builders are checked against it and not against themselves.
 */
const LEGACY_ABI = parseAbi([
  'function approve(address spender, uint256 amount) returns (bool)',
  'struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }',
  'struct Guardrails { int24 minWidth; int24 maxWidth; int24 maxDrift; uint16 maxMovesPerDay; uint16 minDeployedBps; int24 maxTwapDeviation; }',
  'function deposit(PoolKey key, address strategy, Guardrails rails, int24 tickLower, int24 tickUpper, uint256 amount0Max, uint256 amount1Max, bool autoRebalance) payable returns (uint256 id)',
]);

const MANIFEST = DEPLOYMENTS[1301];
const ACCOUNT = `0x${'a1'.repeat(20)}` as Address;
const TEN = parseUnits('10', 18);
const ZERO = 0n;

function poolKeyOf(manifest: DeploymentManifest): PoolKeyStruct {
  return {
    currency0: manifest.demoPool.currency0,
    currency1: manifest.demoPool.currency1,
    fee: manifest.demoPool.fee,
    tickSpacing: manifest.demoPool.tickSpacing,
    hooks: manifest.demoPool.hooks,
  };
}

function requestOf(overrides: Partial<DepositRequest> = {}): DepositRequest {
  return {
    manifest: MANIFEST,
    poolKey: poolKeyOf(MANIFEST),
    strategy: MANIFEST.strategies.trailing,
    rails: DEFAULT_GUARDRAILS,
    tickLower: -120,
    tickUpper: 120,
    amount0: TEN,
    amount1: TEN,
    autoRebalance: true,
    ...overrides,
  };
}

interface SeenRead {
  address: string;
  functionName: string;
  args: readonly unknown[];
}

/** A read client that answers every `allowance` with one value (or fails) and records the reads. */
function contextWith(allowance: bigint | 'fail', manifest = MANIFEST) {
  const seen: SeenRead[] = [];
  const publicClient = {
    readContract: async (request: SeenRead) => {
      seen.push(request);
      if (allowance === 'fail') throw new Error('node down');
      return allowance;
    },
  } as unknown as PublicClient;
  const context: TxStepContext = { account: ACCOUNT, chainId: 1301, manifest, publicClient };
  return { context, seen };
}

function stepOf(steps: TxStep[], id: string): TxStep {
  const step = steps.find((candidate) => candidate.id === id);
  if (!step) throw new Error(`no step ${id}`);
  return step;
}

function callOf(step: TxStep): ContractCall {
  if (typeof step.call === 'function') throw new Error('expected a prebuilt call');
  return step.call;
}

async function runs(step: TxStep, context: TxStepContext): Promise<boolean> {
  return step.when === undefined ? true : await step.when(context);
}

describe('approveWrite (W3, W4)', () => {
  test('approves LeashHook for the maximum on the token itself', () => {
    const write = approveWrite(MANIFEST.demoPool.currency0, MANIFEST.leashHook);
    expect(write.address).toBe(MANIFEST.demoPool.currency0);
    expect(write.functionName).toBe('approve');
    expect(write.args).toEqual([MANIFEST.leashHook, maxUint256]);
    expect(encodeFunctionData(write)).toBe(
      encodeFunctionData({
        abi: LEGACY_ABI,
        functionName: 'approve',
        args: [MANIFEST.leashHook, maxUint256],
      }),
    );
  });
});

describe('depositWrite (W5)', () => {
  test('same contract, function, argument order and units as the old form', () => {
    const rails = {
      minWidth: 180,
      maxWidth: 1200,
      maxDrift: 900,
      maxMovesPerDay: 6,
      minDeployedBps: 4000,
      maxTwapDeviation: 600,
    };
    const amount0 = parseUnits('12.5', 18);
    const amount1 = parseUnits('3', 18);
    const write = depositWrite(
      requestOf({
        strategy: MANIFEST.strategies.volatility,
        rails,
        tickLower: -180,
        tickUpper: 240,
        amount0,
        amount1,
        autoRebalance: false,
      }),
    );

    expect(write.address).toBe(MANIFEST.leashHook);
    expect(write.functionName).toBe('deposit');
    expect(write.args).toEqual([
      poolKeyOf(MANIFEST),
      MANIFEST.strategies.volatility,
      rails,
      -180,
      240,
      amount0,
      amount1,
      false,
    ]);
    // An ERC-20 token 0 sends no value; the contract reverts with BadValue otherwise.
    expect(write.value).toBe(ZERO);
    expect('gas' in write).toBe(false);

    expect(encodeFunctionData(write)).toBe(
      encodeFunctionData({
        abi: LEGACY_ABI,
        functionName: 'deposit',
        args: [
          {
            currency0: MANIFEST.demoPool.currency0,
            currency1: MANIFEST.demoPool.currency1,
            fee: MANIFEST.demoPool.fee,
            tickSpacing: MANIFEST.demoPool.tickSpacing,
            hooks: MANIFEST.demoPool.hooks,
          },
          MANIFEST.strategies.volatility,
          rails,
          -180,
          240,
          amount0,
          amount1,
          false,
        ],
      }),
    );
  });

  test('the pool key is the one passed in (it follows a hook override)', () => {
    const hooks = `0x${'c3'.repeat(20)}` as Address;
    const write = depositWrite(requestOf({ poolKey: { ...poolKeyOf(MANIFEST), hooks } }));
    expect(write.args[0].hooks).toBe(hooks);
  });

  test('with ETH as token 0 the amount travels as value', () => {
    const native: DeploymentManifest = {
      ...MANIFEST,
      demoPool: { ...MANIFEST.demoPool, currency0: zeroAddress },
    };
    const amount0 = parseUnits('0.25', 18);
    const write = depositWrite(
      requestOf({ manifest: native, poolKey: poolKeyOf(native), amount0 }),
    );
    expect(write.value).toBe(amount0);
    expect(write.args[5]).toBe(amount0);
  });
});

describe('depositSteps', () => {
  test('three steps in order: approve token 0, approve token 1, deposit', () => {
    const steps = depositSteps(requestOf());
    expect(steps.map((step) => step.id)).toEqual(['approve0', 'approve1', 'deposit']);
    expect(steps.map((step) => step.label)).toEqual([
      `Approve ${MANIFEST.demoPool.token0Symbol} for LeashHook`,
      `Approve ${MANIFEST.demoPool.token1Symbol} for LeashHook`,
      'Open the position',
    ]);
    expect(steps.map((step) => step.doneLabel)).toEqual([
      `${MANIFEST.demoPool.token0Symbol} approved`,
      `${MANIFEST.demoPool.token1Symbol} approved`,
      'Position opened',
    ]);
  });

  test('each call goes to the right contract with the right arguments, no gas override', () => {
    const request = requestOf();
    const steps = depositSteps(request);

    const approve0 = callOf(stepOf(steps, 'approve0'));
    expect(approve0.address).toBe(MANIFEST.demoPool.currency0);
    expect(approve0.functionName).toBe('approve');
    expect(approve0.args).toEqual([MANIFEST.leashHook, maxUint256]);
    expect(approve0.value).toBeUndefined();
    expect(approve0.gas).toBeUndefined();

    const approve1 = callOf(stepOf(steps, 'approve1'));
    expect(approve1.address).toBe(MANIFEST.demoPool.currency1);
    expect(approve1.functionName).toBe('approve');
    expect(approve1.args).toEqual([MANIFEST.leashHook, maxUint256]);
    expect(approve1.value).toBeUndefined();
    expect(approve1.gas).toBeUndefined();

    const deposit = callOf(stepOf(steps, 'deposit'));
    expect(deposit.address).toBe(MANIFEST.leashHook);
    expect(deposit.functionName).toBe('deposit');
    expect(deposit.args).toEqual(depositWrite(request).args);
    expect(deposit.value).toBe(ZERO);
    expect(deposit.gas).toBeUndefined();
  });

  test('an approval is sent only when the allowance read at that moment is below the amount', async () => {
    const steps = depositSteps(requestOf());

    const short = contextWith(TEN - 1n);
    expect(await runs(stepOf(steps, 'approve0'), short.context)).toBe(true);
    expect(await runs(stepOf(steps, 'approve1'), short.context)).toBe(true);
    // Read on the token, for this wallet, with LeashHook as the spender.
    expect(short.seen).toEqual([
      expect.objectContaining({
        address: MANIFEST.demoPool.currency0,
        functionName: 'allowance',
        args: [ACCOUNT, MANIFEST.leashHook],
      }),
      expect.objectContaining({
        address: MANIFEST.demoPool.currency1,
        functionName: 'allowance',
        args: [ACCOUNT, MANIFEST.leashHook],
      }),
    ]);

    const exact = contextWith(TEN);
    expect(await runs(stepOf(steps, 'approve0'), exact.context)).toBe(false);
    expect(await runs(stepOf(steps, 'approve1'), exact.context)).toBe(false);

    const unlimited = contextWith(maxUint256);
    expect(await runs(stepOf(steps, 'approve0'), unlimited.context)).toBe(false);
    expect(await runs(stepOf(steps, 'approve1'), unlimited.context)).toBe(false);
  });

  test('a token with a zero amount is never approved, and its allowance is not read', async () => {
    const none = contextWith(ZERO);
    const only1 = depositSteps(requestOf({ amount0: ZERO }));
    expect(await runs(stepOf(only1, 'approve0'), none.context)).toBe(false);
    expect(none.seen).toHaveLength(0);
    expect(await runs(stepOf(only1, 'approve1'), none.context)).toBe(true);

    const other = contextWith(ZERO);
    const only0 = depositSteps(requestOf({ amount1: ZERO }));
    expect(await runs(stepOf(only0, 'approve1'), other.context)).toBe(false);
    expect(other.seen).toHaveLength(0);
    expect(await runs(stepOf(only0, 'approve0'), other.context)).toBe(true);
  });

  test('ETH as token 0 is never approved; token 1 still is', async () => {
    const native: DeploymentManifest = {
      ...MANIFEST,
      demoPool: { ...MANIFEST.demoPool, currency0: zeroAddress },
    };
    const steps = depositSteps(requestOf({ manifest: native, poolKey: poolKeyOf(native) }));
    const { context, seen } = contextWith(ZERO, native);
    expect(await runs(stepOf(steps, 'approve0'), context)).toBe(false);
    expect(seen).toHaveLength(0);
    expect(await runs(stepOf(steps, 'approve1'), context)).toBe(true);
    expect(callOf(stepOf(steps, 'deposit')).value).toBe(TEN);
  });

  test('an allowance that cannot be read counts as none: the approval is asked for', async () => {
    const steps = depositSteps(requestOf());
    const { context } = contextWith('fail');
    expect(await runs(stepOf(steps, 'approve0'), context)).toBe(true);
    expect(await runs(stepOf(steps, 'approve1'), context)).toBe(true);
  });

  test('the deposit itself is never skipped', async () => {
    const deposit = stepOf(depositSteps(requestOf()), 'deposit');
    expect(deposit.when).toBeUndefined();
  });

  test('wallet sentences are keyed by step id', () => {
    expect(depositWalletLabels(MANIFEST)).toEqual({
      approve0: `Approve ${MANIFEST.demoPool.token0Symbol} in your wallet`,
      approve1: `Approve ${MANIFEST.demoPool.token1Symbol} in your wallet`,
      deposit: 'Confirm the deposit in your wallet',
    });
  });
});

describe('planDeposit', () => {
  const network = { manifest: MANIFEST, poolKey: poolKeyOf(MANIFEST) };
  const form = (overrides: Partial<DepositFormState> = {}): DepositFormState => ({
    ...DEFAULT_DEPOSIT_FORM,
    ...overrides,
  });

  test('the default form becomes the old default deposit', () => {
    const plan = planDeposit(form(), network);
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.request).toEqual(requestOf());
    expect(plan.steps.map((step) => step.id)).toEqual(['approve0', 'approve1', 'deposit']);
    expect(callOf(stepOf(plan.steps, 'deposit')).args).toEqual([
      poolKeyOf(MANIFEST),
      MANIFEST.strategies.trailing,
      DEFAULT_GUARDRAILS,
      -120,
      120,
      TEN,
      TEN,
      true,
    ]);
    expect(plan.successMessage).toBe('Position opened with TrailingRange. Automatic moves are on.');
  });

  test('strategy, amounts (18 decimals, blank is zero) and the automatic switch are taken from the form', () => {
    const plan = planDeposit(
      form({ strategyKey: 'hold', amount0: ' 2.5 ', amount1: '', autoRebalance: false }),
      network,
    );
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.request.strategy).toBe(MANIFEST.strategies.hold);
    expect(plan.request.amount0).toBe(parseUnits('2.5', 18));
    expect(plan.request.amount1).toBe(ZERO);
    expect(plan.request.autoRebalance).toBe(false);
    expect(plan.successMessage).toBe('Position opened with Hold. Automatic moves are off.');
  });

  test('a broken range stops first, with the old sentence', () => {
    const plan = planDeposit(form({ tickLower: 120, tickUpper: 120, amount0: 'abc' }), network);
    expect(plan).toEqual({
      ok: false,
      reason: 'rules',
      message: 'Lower tick must be strictly less than upper tick.',
      term: null,
    });
  });

  test('a broken rule names its contract term', () => {
    const plan = planDeposit(
      form({ rails: { ...DEFAULT_GUARDRAILS, maxMovesPerDay: 70_000 } }),
      network,
    );
    expect(plan).toEqual({
      ok: false,
      reason: 'rules',
      message: 'Must be between 0 and 65,535.',
      term: 'maxMovesPerDay',
    });
  });

  test('the range comes before a rule, and a rule before the amounts', () => {
    const plan = planDeposit(
      form({
        tickLower: -90,
        rails: { ...DEFAULT_GUARDRAILS, minWidth: 0 },
        amount0: '',
        amount1: '',
      }),
      network,
    );
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.reason).toBe('rules');
    expect(plan.message).toBe(
      `Both ticks must be multiples of tickSpacing (${MANIFEST.demoPool.tickSpacing}).`,
    );
  });

  test('amounts: both zero, negative, and a format the old form refused', () => {
    expect(planDeposit(form({ amount0: '', amount1: '0' }), network)).toEqual({
      ok: false,
      reason: 'amounts',
      message: 'Enter a positive deposit amount for at least one token.',
      term: null,
    });
    expect(planDeposit(form({ amount0: '-1' }), network)).toMatchObject({
      ok: false,
      message: 'Enter a positive deposit amount for at least one token.',
    });
    expect(planDeposit(form({ amount1: '1,000' }), network)).toEqual({
      ok: false,
      reason: 'amounts',
      message: 'Invalid token amount format.',
      term: null,
    });
  });

  test('a strategy without an address is refused last', () => {
    const noHold: DeploymentManifest = {
      ...MANIFEST,
      strategies: { ...MANIFEST.strategies, hold: zeroAddress },
    };
    expect(
      planDeposit(form({ strategyKey: 'hold' }), { manifest: noHold, poolKey: poolKeyOf(noHold) }),
    ).toEqual({
      ok: false,
      reason: 'strategy',
      message: 'Selected strategy address is not configured.',
      term: null,
    });
  });
});
