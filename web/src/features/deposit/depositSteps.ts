import { type Address, maxUint256 } from 'viem';
import { contractCall, isNativeToken0, readErc20Allowance, type TxStep } from '../../data';
import { demoErc20Abi, leashHookAbi } from '../../generated/abis';
import type { DeploymentManifest } from '../../generated/deployments';
import type { PoolKeyStruct } from '../../hooks/useActiveNetwork';
import { isNonZeroAddress } from '../../lib/format';
import { hasValidationErrors } from '../../lib/guardrails';
import { STRATEGY_META } from '../../lib/strategies';
import {
  AMOUNT_FALLBACK_MESSAGE,
  type DepositFormState,
  firstValidationIssue,
  parseDepositAmounts,
  RULES_FALLBACK_MESSAGE,
  STRATEGY_MISSING_MESSAGE,
  successCopy,
  type ValidationKey,
  validateDepositForm,
} from './model';

/**
 * The on-chain writes of "Open a position", built without React: the form and the network go
 * in, the ordered runner steps come out. Same contracts, functions, argument order and units as
 * the old form (approve token 0, approve token 1, `LeashHook.deposit`); no gas override, as
 * before: the wallet estimates.
 */

// Module scope: a BigInt literal inside a component switches React Compiler off for it.
const ZERO = 0n;

export interface DepositNetwork {
  manifest: DeploymentManifest;
  poolKey: PoolKeyStruct;
}

export interface DepositRequest extends DepositNetwork {
  /** `manifest.strategies[strategyKey]`. */
  strategy: Address;
  rails: DepositFormState['rails'];
  tickLower: number;
  tickUpper: number;
  /** Wei, 18 decimals. These are maximums: what does not fit the range stays idle. */
  amount0: bigint;
  amount1: bigint;
  autoRebalance: boolean;
}

/** `token.approve(LeashHook, max)`: unlimited, once, as the old form asked. */
export function approveWrite(token: Address, spender: Address) {
  return {
    address: token,
    abi: demoErc20Abi,
    functionName: 'approve',
    args: [spender, maxUint256],
  } as const;
}

/** `LeashHook.deposit(key, strategy, rails, tickLower, tickUpper, amount0Max, amount1Max, auto)`. */
export function depositWrite(request: DepositRequest) {
  const { manifest, poolKey, rails } = request;
  return {
    address: manifest.leashHook,
    abi: leashHookAbi,
    functionName: 'deposit',
    args: [
      {
        currency0: poolKey.currency0,
        currency1: poolKey.currency1,
        fee: poolKey.fee,
        tickSpacing: poolKey.tickSpacing,
        hooks: poolKey.hooks,
      },
      request.strategy,
      {
        minWidth: rails.minWidth,
        maxWidth: rails.maxWidth,
        maxDrift: rails.maxDrift,
        maxMovesPerDay: rails.maxMovesPerDay,
        minDeployedBps: rails.minDeployedBps,
        maxTwapDeviation: rails.maxTwapDeviation,
      },
      request.tickLower,
      request.tickUpper,
      request.amount0,
      request.amount1,
      request.autoRebalance,
    ],
    // Token 0 is ETH on some networks: then the amount travels as value, and only then.
    value: isNativeToken0(manifest) ? request.amount0 : ZERO,
  } as const;
}

/**
 * Whether the allowance is below the amount, read fresh right before the step. A read that
 * fails counts as no allowance, as before (`data?.allow ?? 0n`): the approval is asked for.
 */
async function allowanceBelow(read: Promise<bigint>, amount: bigint): Promise<boolean> {
  const allowance = await read.catch(() => ZERO);
  return allowance < amount;
}

/** Approve token 0 (if needed), approve token 1 (if needed), deposit. */
export function depositSteps(request: DepositRequest): TxStep[] {
  const { manifest, amount0, amount1 } = request;
  const { demoPool, leashHook } = manifest;
  const native0 = isNativeToken0(manifest);

  return [
    {
      id: 'approve0',
      label: `Approve ${demoPool.token0Symbol} for LeashHook`,
      doneLabel: `${demoPool.token0Symbol} approved`,
      // Never decided on the cached hint: ETH needs none, a zero amount needs none.
      when: ({ publicClient, account }) =>
        !native0 && amount0 > ZERO
          ? allowanceBelow(
              readErc20Allowance(publicClient, demoPool.currency0, account, leashHook),
              amount0,
            )
          : false,
      call: contractCall(approveWrite(demoPool.currency0, leashHook)),
    },
    {
      id: 'approve1',
      label: `Approve ${demoPool.token1Symbol} for LeashHook`,
      doneLabel: `${demoPool.token1Symbol} approved`,
      when: ({ publicClient, account }) =>
        amount1 > ZERO
          ? allowanceBelow(
              readErc20Allowance(publicClient, demoPool.currency1, account, leashHook),
              amount1,
            )
          : false,
      call: contractCall(approveWrite(demoPool.currency1, leashHook)),
    },
    {
      id: 'deposit',
      label: 'Open the position',
      doneLabel: 'Position opened',
      call: contractCall(depositWrite(request)),
    },
  ];
}

/** The sentence of a step while it waits in the wallet, keyed by step id (for `TxProgress`). */
export function depositWalletLabels(manifest: DeploymentManifest): Record<string, string> {
  return {
    approve0: `Approve ${manifest.demoPool.token0Symbol} in your wallet`,
    approve1: `Approve ${manifest.demoPool.token1Symbol} in your wallet`,
    deposit: 'Confirm the deposit in your wallet',
  };
}

export type DepositPlan =
  | {
      ok: true;
      request: DepositRequest;
      steps: TxStep[];
      /** One sentence for the runner (a toast when the screen is not showing). */
      successMessage: string;
    }
  | {
      ok: false;
      /** The old form's exact sentence. */
      message: string;
      /** `rules`: a rule or the range is broken. `amounts`. `strategy`: no address configured. */
      reason: 'rules' | 'amounts' | 'strategy';
      /** The broken rule, for the mono line; null for the range, the amounts and the strategy. */
      term: Exclude<ValidationKey, 'range'> | null;
    };

/**
 * The form's own checks, in the old order (rules and range, then amounts, then the strategy
 * address), and the steps when they pass. Wallet and network checks are the runner's.
 */
export function planDeposit(form: DepositFormState, network: DepositNetwork): DepositPlan {
  const { manifest, poolKey } = network;

  const validation = validateDepositForm(form, manifest);
  if (hasValidationErrors(validation)) {
    const issue = firstValidationIssue(validation);
    return {
      ok: false,
      reason: 'rules',
      message: issue?.message ?? RULES_FALLBACK_MESSAGE,
      term: issue && issue.key !== 'range' ? issue.key : null,
    };
  }

  const parsed = parseDepositAmounts(form.amount0, form.amount1);
  if (parsed.error !== null || parsed.amount0 === undefined || parsed.amount1 === undefined) {
    return {
      ok: false,
      reason: 'amounts',
      message: parsed.error ?? AMOUNT_FALLBACK_MESSAGE,
      term: null,
    };
  }

  const strategy = manifest.strategies[form.strategyKey];
  if (!isNonZeroAddress(strategy)) {
    return { ok: false, reason: 'strategy', message: STRATEGY_MISSING_MESSAGE, term: null };
  }

  const request: DepositRequest = {
    manifest,
    poolKey,
    strategy,
    rails: form.rails,
    tickLower: form.tickLower,
    tickUpper: form.tickUpper,
    amount0: parsed.amount0,
    amount1: parsed.amount1,
    autoRebalance: form.autoRebalance,
  };
  return {
    ok: true,
    request,
    steps: depositSteps(request),
    successMessage: successCopy(STRATEGY_META[form.strategyKey].shortName, form.autoRebalance)
      .message,
  };
}
