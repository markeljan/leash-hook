import { type Address, type PublicClient, zeroAddress } from 'viem';
import { leashHookAbi } from '../generated/abis';
import type { DeploymentManifest } from '../generated/deployments';

/** What LeashHook holds about a strategy's fee (`LeashHook.strategies(strategy)`). */
export interface StrategyFee {
  /**
   * The share of the gain above the benchmark that goes to the strategy's author, in basis
   * points (1500 is 15%). Fixed when the strategy was registered. 0 for an unregistered one.
   */
  perfFeeBps: number;
  /** Who receives the fee. The zero address when the strategy is not registered. */
  author: Address;
  /** False when LeashHook does not know the strategy: a deposit with it would be refused. */
  registered: boolean;
}

/** One read: the fee and the author of a strategy, straight from the hook's registry. */
export async function fetchStrategyFee(
  publicClient: PublicClient,
  manifest: DeploymentManifest,
  strategy: Address,
): Promise<StrategyFee> {
  const [author, perfFeeBps] = await publicClient.readContract({
    address: manifest.leashHook,
    abi: leashHookAbi,
    functionName: 'strategies',
    args: [strategy],
  });
  return {
    perfFeeBps: Number(perfFeeBps),
    author,
    registered: author.toLowerCase() !== zeroAddress,
  };
}
