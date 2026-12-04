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
import { MAX_IN_MESSAGE, ROUTER_MISSING_MESSAGE, TARGET_RANGE_MESSAGE } from './model';
import {
  approveRouterWrite,
  faucetSteps,
  mintWrite,
  planFaucet,
  planSwap,
  SWAP_GAS_FLOOR,
  SWAP_WALLET_LABELS,
  type SwapRequest,
  swapGasFor,
  swapSteps,
  swapWrite,
} from './testnetSteps';

/**
 * The acceptance table of the old app (legacy-contract-calls.md A.2 and A.4: writes W1, W2 and
 * W6 to W8), typed out here on its own so the builders are checked against it and not against
 * themselves.
 */
const LEGACY_ABI = parseAbi([
  'function mint(address to, uint256 amount)',
  'function approve(address spender, uint256 amount) returns (bool)',
  'struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }',
  'function swapToTick(PoolKey key, int24 targetTick, uint256 maxAmountIn)',
]);

const MANIFEST = DEPLOYMENTS[1301];
const { currency0, currency1, token0Symbol, token1Symbol } = MANIFEST.demoPool;
const ACCOUNT = `0x${'a1'.repeat(20)}` as Address;
const CEILING = parseUnits('500000', 18);
const THOUSAND = 1000000000000000000000n;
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

function requestOf(overrides: Partial<SwapRequest> = {}): SwapRequest {
  return {
    manifest: MANIFEST,
    poolKey: poolKeyOf(MANIFEST),
    targetTick: 310,
    maxAmountIn: CEILING,
    latestTick: 60,
    ...overrides,
  };
}

interface SeenRead {
  address: string;
  functionName: string;
  args: readonly unknown[];
}

interface SeenEstimate extends SeenRead {
  account: string;
}

interface ChainAnswers {
  balance?: bigint | 'fail';
  allowance?: bigint | 'fail';
  estimate?: bigint | 'fail';
}

/** A read client that answers `balanceOf`, `allowance` and the gas estimate, and records them. */
function contextWith(answers: ChainAnswers = {}, manifest = MANIFEST) {
  const reads: SeenRead[] = [];
  const estimates: SeenEstimate[] = [];
  const publicClient = {
    readContract: async (request: SeenRead) => {
      reads.push(request);
      const answer = request.functionName === 'balanceOf' ? answers.balance : answers.allowance;
      if (answer === undefined || answer === 'fail') throw new Error('node down');
      return answer;
    },
    estimateContractGas: async (request: SeenEstimate) => {
      estimates.push(request);
      if (answers.estimate === undefined || answers.estimate === 'fail') {
        throw new Error('execution reverted');
      }
      return answers.estimate;
    },
  } as unknown as PublicClient;
  const context: TxStepContext = { account: ACCOUNT, chainId: 1301, manifest, publicClient };
  return { context, reads, estimates };
}

function stepOf(steps: TxStep[], id: string): TxStep {
  const step = steps.find((candidate) => candidate.id === id);
  if (!step) throw new Error(`no step ${id}`);
  return step;
}

async function callOf(step: TxStep, context: TxStepContext): Promise<ContractCall> {
  return typeof step.call === 'function' ? await step.call(context) : step.call;
}

async function runs(step: TxStep, context: TxStepContext): Promise<boolean> {
  return step.when === undefined ? true : await step.when(context);
}

describe('the gas rule: max(1.4M, 1.2 x estimate)', () => {
  test('the floor', () => {
    expect(SWAP_GAS_FLOOR).toBe(1400000n);
  });

  test('no estimate: the floor', () => {
    expect(swapGasFor(null)).toBe(1400000n);
  });

  test('a small estimate: the floor', () => {
    expect(swapGasFor(300000n)).toBe(1400000n);
    // 1.2 x 1,166,666 = 1,399,999 (integer division): still the floor.
    expect(swapGasFor(1166666n)).toBe(1400000n);
  });

  test('a large estimate: the estimate plus 20%, rounded down', () => {
    expect(swapGasFor(1166667n)).toBe(1400000n);
    expect(swapGasFor(1166668n)).toBe(1400001n);
    expect(swapGasFor(2000000n)).toBe(2400000n);
    expect(swapGasFor(2000001n)).toBe(2400001n);
  });
});

describe('the writes against the legacy table', () => {
  test('W6 / W1 / W2: mint(to, amount) on the token itself', () => {
    const write = mintWrite(currency1, ACCOUNT, CEILING);
    expect(write.address).toBe(currency1);
    expect(write.functionName).toBe('mint');
    expect(write.args).toEqual([ACCOUNT, CEILING]);
    expect(encodeFunctionData(write)).toBe(
      encodeFunctionData({ abi: LEGACY_ABI, functionName: 'mint', args: [ACCOUNT, CEILING] }),
    );
  });

  test('W7: approve(DemoPoolRouter, maxUint256) on the spend token', () => {
    const write = approveRouterWrite(MANIFEST, currency1);
    expect(write.address).toBe(currency1);
    expect(write.functionName).toBe('approve');
    expect(write.args).toEqual([MANIFEST.swapRouter, maxUint256]);
    expect(encodeFunctionData(write)).toBe(
      encodeFunctionData({
        abi: LEGACY_ABI,
        functionName: 'approve',
        args: [MANIFEST.swapRouter, maxUint256],
      }),
    );
  });

  test('W8: swapToTick(poolKey, targetTick, maxAmountIn) on DemoPoolRouter', () => {
    const poolKey = poolKeyOf(MANIFEST);
    const write = swapWrite(MANIFEST, poolKey, -130, CEILING);
    expect(write.address).toBe(MANIFEST.swapRouter);
    expect(write.functionName).toBe('swapToTick');
    expect(write.args).toEqual([poolKey, -130, CEILING]);
    expect(encodeFunctionData(write)).toBe(
      encodeFunctionData({
        abi: LEGACY_ABI,
        functionName: 'swapToTick',
        args: [poolKey, -130, CEILING],
      }),
    );
  });
});

describe('swapSteps', () => {
  test('three steps in order: top up, approve, swap', () => {
    const steps = swapSteps(requestOf());
    expect(steps.map((step) => step.id)).toEqual(['top-up', 'approve', 'swap']);
    expect(steps.map((step) => step.label)).toEqual([
      `Top up ${token1Symbol}`,
      `Approve ${token1Symbol}`,
      'Swap to tick +310',
    ]);
    expect(steps.map((step) => step.doneLabel)).toEqual([
      `${token1Symbol} topped up`,
      `${token1Symbol} approved`,
      'Swap confirmed',
    ]);
  });

  test('pushing up spends token 1: it is the token read, minted and approved', async () => {
    const { context, reads } = contextWith({ balance: ZERO, allowance: ZERO });
    const steps = swapSteps(requestOf({ targetTick: 310, latestTick: 60 }));

    expect(await runs(stepOf(steps, 'top-up'), context)).toBe(true);
    expect(await runs(stepOf(steps, 'approve'), context)).toBe(true);
    expect(reads).toEqual([
      expect.objectContaining({ address: currency1, functionName: 'balanceOf', args: [ACCOUNT] }),
      expect.objectContaining({
        address: currency1,
        functionName: 'allowance',
        args: [ACCOUNT, MANIFEST.swapRouter],
      }),
    ]);

    const mint = await callOf(stepOf(steps, 'top-up'), context);
    expect(mint.address).toBe(currency1);
    expect(mint.functionName).toBe('mint');
    // The WHOLE ceiling is minted to the connected wallet, not the shortfall.
    expect(mint.args).toEqual([ACCOUNT, CEILING]);
    expect(mint.value).toBeUndefined();
    expect(mint.gas).toBeUndefined();

    const approve = await callOf(stepOf(steps, 'approve'), context);
    expect(approve.address).toBe(currency1);
    expect(approve.functionName).toBe('approve');
    expect(approve.args).toEqual([MANIFEST.swapRouter, maxUint256]);
    expect(approve.value).toBeUndefined();
    expect(approve.gas).toBeUndefined();
  });

  test('pushing down spends token 0', async () => {
    const { context, reads } = contextWith({ balance: ZERO, allowance: ZERO });
    const steps = swapSteps(requestOf({ targetTick: 0, latestTick: 60 }));
    expect(steps[0]?.label).toBe(`Top up ${token0Symbol}`);

    expect(await runs(stepOf(steps, 'top-up'), context)).toBe(true);
    expect(await runs(stepOf(steps, 'approve'), context)).toBe(true);
    expect(reads.map((read) => read.address)).toEqual([currency0, currency0]);
    expect((await callOf(stepOf(steps, 'top-up'), context)).address).toBe(currency0);
    expect((await callOf(stepOf(steps, 'approve'), context)).address).toBe(currency0);
  });

  test('with no recorded tick the sign of the target picks the token', async () => {
    const { context } = contextWith({ balance: ZERO, allowance: ZERO });
    const down = swapSteps(requestOf({ targetTick: -130, latestTick: null }));
    const up = swapSteps(requestOf({ targetTick: 0, latestTick: null }));
    expect((await callOf(stepOf(down, 'top-up'), context)).address).toBe(currency0);
    expect((await callOf(stepOf(up, 'top-up'), context)).address).toBe(currency1);
  });

  test('top-up is skipped when the balance covers the ceiling, sent when it is one wei short', async () => {
    const steps = swapSteps(requestOf());
    const topUp = stepOf(steps, 'top-up');
    expect(await runs(topUp, contextWith({ balance: CEILING }).context)).toBe(false);
    expect(await runs(topUp, contextWith({ balance: CEILING + 1n }).context)).toBe(false);
    expect(await runs(topUp, contextWith({ balance: CEILING - 1n }).context)).toBe(true);
  });

  test('approval is skipped when the router allowance covers the ceiling', async () => {
    const steps = swapSteps(requestOf());
    const approve = stepOf(steps, 'approve');
    expect(await runs(approve, contextWith({ allowance: CEILING }).context)).toBe(false);
    expect(await runs(approve, contextWith({ allowance: maxUint256 }).context)).toBe(false);
    expect(await runs(approve, contextWith({ allowance: CEILING - 1n }).context)).toBe(true);
  });

  test('a failed balance or allowance read stops the run instead of guessing', async () => {
    const steps = swapSteps(requestOf());
    const { context } = contextWith({ balance: 'fail', allowance: 'fail' });
    await expect(runs(stepOf(steps, 'top-up'), context)).rejects.toThrow('node down');
    await expect(runs(stepOf(steps, 'approve'), context)).rejects.toThrow('node down');
  });

  test('a native spend token: nothing is read, minted or approved', async () => {
    const native: DeploymentManifest = {
      ...MANIFEST,
      demoPool: { ...MANIFEST.demoPool, currency0: zeroAddress, token0Symbol: 'ETH' },
    };
    const { context, reads } = contextWith({ balance: ZERO, allowance: ZERO }, native);
    const steps = swapSteps(
      requestOf({ manifest: native, poolKey: poolKeyOf(native), targetTick: -310, latestTick: 0 }),
    );
    expect(await runs(stepOf(steps, 'top-up'), context)).toBe(false);
    expect(await runs(stepOf(steps, 'approve'), context)).toBe(false);
    expect(reads).toEqual([]);
    // The swap itself always runs.
    expect(stepOf(steps, 'swap').when).toBeUndefined();
  });

  test('the swap: estimated on the read client for the wallet, sent with the padded gas', async () => {
    const request = requestOf({ targetTick: -130 });
    const { context, estimates } = contextWith({ estimate: 2000000n });
    const call = await callOf(stepOf(swapSteps(request), 'swap'), context);

    expect(estimates).toEqual([
      expect.objectContaining({
        account: ACCOUNT,
        address: MANIFEST.swapRouter,
        functionName: 'swapToTick',
        args: [request.poolKey, -130, CEILING],
      }),
    ]);
    expect(call.address).toBe(MANIFEST.swapRouter);
    expect(call.functionName).toBe('swapToTick');
    expect(call.args).toEqual([request.poolKey, -130, CEILING]);
    expect(call.value).toBeUndefined();
    expect(call.gas).toBe(2400000n);
  });

  test('the swap: a small estimate is raised to the floor', async () => {
    const { context } = contextWith({ estimate: 400000n });
    const call = await callOf(stepOf(swapSteps(requestOf()), 'swap'), context);
    expect(call.gas).toBe(1400000n);
  });

  test('the swap: a failed estimate is swallowed and the floor is used', async () => {
    const { context, estimates } = contextWith({ estimate: 'fail' });
    const call = await callOf(stepOf(swapSteps(requestOf()), 'swap'), context);
    expect(estimates).toHaveLength(1);
    expect(call.functionName).toBe('swapToTick');
    expect(call.gas).toBe(1400000n);
  });

  test('wallet sentences are keyed by step id', () => {
    expect(SWAP_WALLET_LABELS).toEqual({
      'top-up': 'Confirm the top-up in your wallet',
      approve: 'Confirm the approval in your wallet',
      swap: 'Confirm the swap in your wallet',
    });
    expect(Object.keys(SWAP_WALLET_LABELS)).toEqual(swapSteps(requestOf()).map((step) => step.id));
  });
});

describe('planSwap: form and network in, steps out', () => {
  const network = { manifest: MANIFEST, poolKey: poolKeyOf(MANIFEST) };
  const form = { targetText: '310', maxInText: '500000' };

  test('a valid form gives the request, the steps, the key and the success sentence', () => {
    const plan = planSwap({ ...network, form, targetTick: 310, latestTick: 60, isReady: true });
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.request).toEqual(requestOf());
    expect(plan.steps.map((step) => step.id)).toEqual(['top-up', 'approve', 'swap']);
    expect(plan.key).toBe('swap-310');
    expect(plan.successMessage).toBe('Swap confirmed. The pool was pushed toward tick +310.');
  });

  test('a quick target overrides the typed tick; a blank ceiling means 500000', () => {
    const plan = planSwap({
      ...network,
      form: { targetText: '310', maxInText: '  ' },
      targetTick: -130,
      latestTick: 60,
      isReady: true,
    });
    if (!plan.ok) throw new Error(plan.message);
    expect(plan.request.targetTick).toBe(-130);
    expect(plan.request.maxAmountIn).toBe(CEILING);
    expect(plan.key).toBe('swap--130');
    expect(plan.successMessage).toBe('Swap confirmed. The pool was pushed toward tick −130.');
  });

  test('refusals carry the old sentences and build no steps', () => {
    expect(planSwap({ ...network, form, targetTick: 310, latestTick: 60, isReady: false })).toEqual(
      { ok: false, field: 'router', message: ROUTER_MISSING_MESSAGE },
    );
    expect(
      planSwap({
        manifest: { ...MANIFEST, swapRouter: zeroAddress },
        poolKey: network.poolKey,
        form,
        targetTick: 310,
        latestTick: 60,
        isReady: true,
      }),
    ).toEqual({ ok: false, field: 'router', message: ROUTER_MISSING_MESSAGE });
    expect(planSwap({ ...network, form, targetTick: 1.5, latestTick: 60, isReady: true })).toEqual({
      ok: false,
      field: 'target',
      message: TARGET_RANGE_MESSAGE,
    });
    expect(planSwap({ ...network, form, targetTick: 60, latestTick: 60, isReady: true })).toEqual({
      ok: false,
      field: 'target',
      message: 'Pool is already at tick +60. Choose a different target tick.',
    });
    expect(
      planSwap({
        ...network,
        form: { targetText: '310', maxInText: '0' },
        targetTick: 310,
        latestTick: 60,
        isReady: true,
      }),
    ).toEqual({ ok: false, field: 'maxIn', message: MAX_IN_MESSAGE });
  });
});

describe('faucetSteps (W1, W2)', () => {
  test('mint 1,000 of token 0, then 1,000 of token 1, to the connected wallet', async () => {
    const { context } = contextWith();
    const steps = faucetSteps(MANIFEST);
    expect(steps.map((step) => step.id)).toEqual(['mint0', 'mint1']);
    expect(steps.map((step) => step.label)).toEqual([
      `Mint 1,000 ${token0Symbol}`,
      `Mint 1,000 ${token1Symbol}`,
    ]);
    expect(steps.every((step) => step.when === undefined)).toBe(true);

    const [first, second] = await Promise.all(steps.map((step) => callOf(step, context)));
    expect(first?.address).toBe(currency0);
    expect(first?.functionName).toBe('mint');
    expect(first?.args).toEqual([ACCOUNT, THOUSAND]);
    expect(first?.value).toBeUndefined();
    expect(first?.gas).toBeUndefined();
    expect(second?.address).toBe(currency1);
    expect(second?.functionName).toBe('mint');
    expect(second?.args).toEqual([ACCOUNT, THOUSAND]);
  });

  test('a native token 0 is skipped: only token 1 is minted', async () => {
    const native: DeploymentManifest = {
      ...MANIFEST,
      demoPool: { ...MANIFEST.demoPool, currency0: zeroAddress, token0Symbol: 'ETH' },
    };
    const { context } = contextWith({}, native);
    const steps = faucetSteps(native);
    expect(steps.map((step) => step.id)).toEqual(['mint1']);
    const [only] = steps;
    if (!only) throw new Error('no step');
    expect((await callOf(only, context)).address).toBe(currency1);
  });

  test('an unset token 1 is skipped', () => {
    const noToken1: DeploymentManifest = {
      ...MANIFEST,
      demoPool: { ...MANIFEST.demoPool, currency1: zeroAddress },
    };
    expect(faucetSteps(noToken1).map((step) => step.id)).toEqual(['mint0']);
  });

  test('the run only asks for balances again', () => {
    const plan = planFaucet(MANIFEST);
    expect(plan.invalidate).toBe('balances');
    expect(plan.key).toBe('faucet');
    expect(plan.steps.map((step) => step.id)).toEqual(['mint0', 'mint1']);
    expect(plan.successMessage).toBe(`Minted 1,000 ${token0Symbol} and 1,000 ${token1Symbol}.`);
    expect(plan.walletLabels).toEqual({
      mint0: `Confirm the ${token0Symbol} mint in your wallet`,
      mint1: `Confirm the ${token1Symbol} mint in your wallet`,
    });
  });
});
