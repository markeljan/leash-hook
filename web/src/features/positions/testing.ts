/** Test fixtures for the My positions screen. Nothing here is imported by the app. */
import type { HydratedPosition } from '../../data';

export const OWNER = '0x00000000000000000000000000000000000000A1' as const;
export const STRANGER = '0x00000000000000000000000000000000000000B2' as const;

const ONE = 10n ** 18n;

/** A position that never moved, with nothing to do. Override what a test is about. */
export function makePosition(overrides: Partial<HydratedPosition> = {}): HydratedPosition {
  return {
    id: 7n,
    owner: OWNER,
    strategy: '0x00000000000000000000000000000000000000C3',
    author: '0x00000000000000000000000000000000000000D4',
    tickLower: -180,
    tickUpper: 180,
    benchLower: -180,
    benchUpper: 180,
    lastMoveDay: 0,
    movesToday: 0,
    liquidity: 1_000n,
    benchLiquidity: 1_000n,
    idle0: 0n,
    idle1: 0n,
    rails: {
      minWidth: 180,
      maxWidth: 900,
      maxDrift: 300,
      maxMovesPerDay: 5,
      minDeployedBps: 3_500,
      maxTwapDeviation: 250,
    },
    autoRebalance: false,
    actualValue: 5n * ONE,
    benchValue: 5n * ONE,
    perfFeeBps: 1_000,
    preview: { status: 'ready', move: false, allowed: false, newLower: -180, newUpper: 180 },
    ...overrides,
  };
}
