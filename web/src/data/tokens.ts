import { type Address, maxUint256, type PublicClient, zeroAddress } from 'viem';
import { demoErc20Abi, leashHookAbi } from '../generated/abis';
import type { DeploymentManifest } from '../generated/deployments';

/**
 * Token balances, allowances and claimable strategy fees of the connected wallet, read on the
 * app's own client. Token amounts are 18-decimal wei everywhere, as before.
 */

export interface TokenBalances {
  /** Wallet balance of token 0 (the native balance when token 0 is ETH). */
  bal0: bigint;
  /** Wallet balance of token 1. */
  bal1: bigint;
  /** What LeashHook may spend of token 0 (unlimited when token 0 is ETH). */
  allow0: bigint;
  /** What LeashHook may spend of token 1. */
  allow1: bigint;
}

export interface AuthorFees {
  /** Claimable strategy fees in token 0 wei. */
  owed0: bigint;
  /** Claimable strategy fees in token 1 wei. */
  owed1: bigint;
}

/** True when the pool's token 0 is the chain's native currency (the zero address). */
export function isNativeToken0(manifest: DeploymentManifest): boolean {
  return manifest.demoPool.currency0.toLowerCase() === zeroAddress;
}

/** ERC-20 balance of `owner`. */
export async function readErc20Balance(
  publicClient: PublicClient,
  token: Address,
  owner: Address,
): Promise<bigint> {
  const balance = await publicClient.readContract({
    address: token,
    abi: demoErc20Abi,
    functionName: 'balanceOf',
    args: [owner],
  });
  return BigInt(balance);
}

/** What `spender` may take of `owner`'s `token`. */
export async function readErc20Allowance(
  publicClient: PublicClient,
  token: Address,
  owner: Address,
  spender: Address,
): Promise<bigint> {
  const allowance = await publicClient.readContract({
    address: token,
    abi: demoErc20Abi,
    functionName: 'allowance',
    args: [owner, spender],
  });
  return BigInt(allowance);
}

/** Both balances and both LeashHook allowances, in four parallel reads. */
export async function fetchTokenBalances(
  publicClient: PublicClient,
  manifest: DeploymentManifest,
  owner: Address,
): Promise<TokenBalances> {
  const { currency0, currency1 } = manifest.demoPool;
  const native0 = isNativeToken0(manifest);
  const [bal0, bal1, allow0, allow1] = await Promise.all([
    native0
      ? publicClient.getBalance({ address: owner })
      : readErc20Balance(publicClient, currency0, owner),
    readErc20Balance(publicClient, currency1, owner),
    native0
      ? Promise.resolve(maxUint256)
      : readErc20Allowance(publicClient, currency0, owner, manifest.leashHook),
    readErc20Allowance(publicClient, currency1, owner, manifest.leashHook),
  ]);
  return { bal0: BigInt(bal0), bal1: BigInt(bal1), allow0: BigInt(allow0), allow1: BigInt(allow1) };
}

/** Strategy fees `owner` can claim, per pool token. */
export async function fetchAuthorFees(
  publicClient: PublicClient,
  manifest: DeploymentManifest,
  owner: Address,
): Promise<AuthorFees> {
  const [owed0, owed1] = await Promise.all([
    publicClient.readContract({
      address: manifest.leashHook,
      abi: leashHookAbi,
      functionName: 'owed',
      args: [owner, manifest.demoPool.currency0],
    }),
    publicClient.readContract({
      address: manifest.leashHook,
      abi: leashHookAbi,
      functionName: 'owed',
      args: [owner, manifest.demoPool.currency1],
    }),
  ]);
  return { owed0: BigInt(owed0), owed1: BigInt(owed1) };
}
