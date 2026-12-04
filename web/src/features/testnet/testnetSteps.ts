import { type Address, maxUint256 } from 'viem';
import { contractCall, readErc20Allowance, readErc20Balance, type TxStep } from '../../data';
import { demoErc20Abi, demoPoolRouterAbi } from '../../generated/abis';
import type { DeploymentManifest } from '../../generated/deployments';
import type { PoolKeyStruct } from '../../hooks/useActiveNetwork';
import { displayTick } from '../../lib/display';
import {
  checkSwap,
  FAUCET_AMOUNT,
  faucetCopyOf,
  faucetTokensOf,
  isRouterAvailable,
  type SwapField,
  type SwapFormState,
  spendTokenOf,
} from './model';

/**
 * The on-chain writes of "Testnet tools", built without React: the form and the network go in,
 * the ordered runner steps come out. Same contracts, functions, argument order, units and gas
 * rule as the old swap panel (mint, approve, `DemoPoolRouter.swapToTick`) and the old faucet
 * (`mint` on each demo token).
 */

// Module scope: a BigInt literal inside a component switches React Compiler off for it.

/**
 * The swap never goes out with less gas than this. The hook runs up to four automatic moves
 * inside the swap, each in its own guarded call; a wallet estimate sized for one path starves
 * them, and they then fail without any error.
 */
export const SWAP_GAS_FLOOR = 1_400_000n;
const GAS_PAD_NUMERATOR = 12n;
const GAS_PAD_DENOMINATOR = 10n;

/** The gas the swap is sent with: the estimate plus 20%, never below the floor. No estimate: the floor. */
export function swapGasFor(estimated: bigint | null): bigint {
  if (estimated === null) return SWAP_GAS_FLOOR;
  const padded = (estimated * GAS_PAD_NUMERATOR) / GAS_PAD_DENOMINATOR;
  return padded > SWAP_GAS_FLOOR ? padded : SWAP_GAS_FLOOR;
}

/* -------------------------------------------------------------------------------------------
 * The writes
 * ---------------------------------------------------------------------------------------- */

/** `DemoERC20.mint(to, amount)`: the top-up before a swap (W6) and the faucet (W1, W2). */
export function mintWrite(token: Address, to: Address, amount: bigint) {
  return {
    address: token,
    abi: demoErc20Abi,
    functionName: 'mint',
    args: [to, amount],
  } as const;
}

/** `DemoERC20.approve(DemoPoolRouter, max)`: lets the demo router spend the token, once (W7). */
export function approveRouterWrite(manifest: DeploymentManifest, token: Address) {
  return {
    address: token,
    abi: demoErc20Abi,
    functionName: 'approve',
    args: [manifest.swapRouter, maxUint256],
  } as const;
}

/** `DemoPoolRouter.swapToTick(key, targetTick, maxAmountIn)` (W8), without the gas. */
export function swapWrite(
  manifest: DeploymentManifest,
  poolKey: PoolKeyStruct,
  targetTick: number,
  maxAmountIn: bigint,
) {
  return {
    address: manifest.swapRouter,
    abi: demoPoolRouterAbi,
    functionName: 'swapToTick',
    args: [poolKey, targetTick, maxAmountIn],
  } as const;
}

/* -------------------------------------------------------------------------------------------
 * Swap: top up (if short), approve (if needed), swap
 * ---------------------------------------------------------------------------------------- */

export interface SwapNetwork {
  manifest: DeploymentManifest;
  poolKey: PoolKeyStruct;
}

export interface SwapRequest extends SwapNetwork {
  targetTick: number;
  /** The spend ceiling in wei (18 decimals) of the spend token. */
  maxAmountIn: bigint;
  /** The last recorded tick when the swap was started: it decides which token is spent. */
  latestTick: number | null;
}

export const SWAP_STEP_IDS = { topUp: 'top-up', approve: 'approve', swap: 'swap' } as const;

/**
 * Top up the spend token when the balance is below the ceiling (the WHOLE ceiling is minted,
 * not the shortfall), approve the router when its allowance is below the ceiling, then swap.
 * Balance and allowance are read fresh, right before each step. With a native spend token
 * there is nothing to mint or approve.
 */
export function swapSteps(request: SwapRequest): TxStep[] {
  const { manifest, poolKey, targetTick, maxAmountIn, latestTick } = request;
  const spend = spendTokenOf(manifest, targetTick, latestTick);
  const write = swapWrite(manifest, poolKey, targetTick, maxAmountIn);

  return [
    {
      id: SWAP_STEP_IDS.topUp,
      label: `Top up ${spend.symbol}`,
      doneLabel: `${spend.symbol} topped up`,
      when: async ({ publicClient, account }) =>
        !spend.isNative &&
        (await readErc20Balance(publicClient, spend.token, account)) < maxAmountIn,
      call: ({ account }) => contractCall(mintWrite(spend.token, account, maxAmountIn)),
    },
    {
      id: SWAP_STEP_IDS.approve,
      label: `Approve ${spend.symbol}`,
      doneLabel: `${spend.symbol} approved`,
      when: async ({ publicClient, account }) =>
        !spend.isNative &&
        (await readErc20Allowance(publicClient, spend.token, account, manifest.swapRouter)) <
          maxAmountIn,
      call: contractCall(approveRouterWrite(manifest, spend.token)),
    },
    {
      id: SWAP_STEP_IDS.swap,
      label: `Swap to tick ${displayTick(targetTick)}`,
      doneLabel: 'Swap confirmed',
      // Built right before sending, after the steps before it were confirmed.
      call: async ({ publicClient, account }) => {
        // A failed estimate is swallowed on purpose: the swap still goes out with the floor.
        const estimated = await publicClient
          .estimateContractGas({ ...write, account })
          .catch(() => null);
        return contractCall({ ...write, gas: swapGasFor(estimated) });
      },
    },
  ];
}

/** What each step says while it waits in the wallet, keyed by step id. */
export const SWAP_WALLET_LABELS: Record<string, string> = {
  [SWAP_STEP_IDS.topUp]: 'Confirm the top-up in your wallet',
  [SWAP_STEP_IDS.approve]: 'Confirm the approval in your wallet',
  [SWAP_STEP_IDS.swap]: 'Confirm the swap in your wallet',
};

export type SwapPlan =
  | {
      ok: true;
      request: SwapRequest;
      steps: TxStep[];
      /** Which control's run this is: `swap-<tick>`. */
      key: string;
      successMessage: string;
    }
  | { ok: false; field: SwapField; message: string };

export interface SwapPlanInput extends SwapNetwork {
  form: SwapFormState;
  /** The tick to swap to: the typed target, or the quick target that was pressed. */
  targetTick: number;
  latestTick: number | null;
  isReady: boolean;
}

/** The form and the network in; the checked request and its ordered steps out. */
export function planSwap(input: SwapPlanInput): SwapPlan {
  const { manifest, poolKey, form, targetTick, latestTick, isReady } = input;
  const check = checkSwap({
    targetTick,
    maxInText: form.maxInText,
    latestTick,
    routerAvailable: isRouterAvailable(isReady, manifest),
  });
  if (!check.ok) return check;

  const request: SwapRequest = {
    manifest,
    poolKey,
    targetTick: check.targetTick,
    maxAmountIn: check.maxAmountIn,
    latestTick,
  };
  return {
    ok: true,
    request,
    steps: swapSteps(request),
    key: `swap-${check.targetTick}`,
    // The receipt says the swap went through, not that the target was reached.
    successMessage: `Swap confirmed. The pool was pushed toward tick ${displayTick(check.targetTick)}.`,
  };
}

/* -------------------------------------------------------------------------------------------
 * Faucet: mint 1,000 of each demo token
 * ---------------------------------------------------------------------------------------- */

/** One `mint(account, 1,000 tokens)` per demo token, token 0 first. A native token 0 is left out. */
export function faucetSteps(manifest: DeploymentManifest): TxStep[] {
  return faucetTokensOf(manifest).map((token) => ({
    id: `mint${token.index}`,
    label: `Mint 1,000 ${token.symbol}`,
    doneLabel: `1,000 ${token.symbol} minted`,
    call: ({ account }) => contractCall(mintWrite(token.address, account, FAUCET_AMOUNT)),
  }));
}

export function faucetWalletLabels(manifest: DeploymentManifest): Record<string, string> {
  return Object.fromEntries(
    faucetTokensOf(manifest).map((token) => [
      `mint${token.index}`,
      `Confirm the ${token.symbol} mint in your wallet`,
    ]),
  );
}

export interface FaucetPlan {
  steps: TxStep[];
  successMessage: string;
  walletLabels: Record<string, string>;
  /** The faucet only changes wallet balances: nothing else is asked again (as before). */
  invalidate: 'balances';
  key: 'faucet';
}

export function planFaucet(manifest: DeploymentManifest): FaucetPlan {
  return {
    steps: faucetSteps(manifest),
    successMessage: faucetCopyOf(faucetTokensOf(manifest)).success,
    walletLabels: faucetWalletLabels(manifest),
    invalidate: 'balances',
    key: 'faucet',
  };
}
