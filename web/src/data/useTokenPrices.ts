import { useNetwork } from '../hooks/useNetwork';
import { type TokenPrices, tokenPrices } from '../lib/usd';
import { useEthUsd } from './useEthUsd';
import { useTelemetry } from './useTelemetry';

/**
 * USD per token for the network's demo pool: LUSD at $1 and LETH at the pool price, so the two
 * sides always balance. Follows the pool's latest tick (the average while there is none).
 */
export function useTokenPrices(): TokenPrices {
  const { manifest } = useNetwork();
  const telemetry = useTelemetry();
  const ethUsd = useEthUsd();
  const { token0Symbol, token1Symbol } = manifest.demoPool;
  const tick = telemetry.data?.latestTick ?? telemetry.data?.twapTick ?? null;
  return tokenPrices({ token0Symbol, token1Symbol, tick, ethUsd });
}
