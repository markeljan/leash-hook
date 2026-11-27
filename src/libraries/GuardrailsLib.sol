// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {Guardrails} from "../types/LeashTypes.sol";

/// @title GuardrailsLib
/// @notice The single definition of what a strategy is allowed to do.
/// Used by the hook for live moves and by the backtester for simulated ones.
library GuardrailsLib {
    /// @notice Whether a set of guardrails is internally consistent for a pool.
    function valid(Guardrails memory g, int24 tickSpacing) internal pure returns (bool) {
        return tickSpacing > 0 && g.minWidth >= tickSpacing && g.minWidth <= g.maxWidth && g.maxDrift >= 0
            && g.minDeployedBps <= 10_000 && g.maxTwapDeviation >= 0;
    }

    /// @notice Whether a range is well formed and within the width limits.
    function fits(Guardrails memory g, int24 tickSpacing, int24 tickLower, int24 tickUpper)
        internal
        pure
        returns (bool)
    {
        if (tickLower >= tickUpper) return false;
        if (tickLower % tickSpacing != 0 || tickUpper % tickSpacing != 0) return false;
        if (tickLower < TickMath.minUsableTick(tickSpacing) || tickUpper > TickMath.maxUsableTick(tickSpacing)) {
            return false;
        }
        int24 width = tickUpper - tickLower;
        return width >= g.minWidth && width <= g.maxWidth;
    }

    /// @notice Whether moving from the old range to the new one is permitted.
    /// @dev Drift is measured between range centres. Sums are compared to avoid halving odd widths.
    function allows(
        Guardrails memory g,
        int24 tickSpacing,
        int24 oldLower,
        int24 oldUpper,
        int24 newLower,
        int24 newUpper
    ) internal pure returns (bool) {
        if (!fits(g, tickSpacing, newLower, newUpper)) return false;
        int256 drift2 = (int256(newLower) + newUpper) - (int256(oldLower) + oldUpper);
        if (drift2 < 0) drift2 = -drift2;
        return drift2 <= 2 * int256(g.maxDrift);
    }

    /// @notice Whether enough of the position is working after a move.
    /// @param deployedValue Value placed in the pool.
    /// @param idleValue Value left outside it, in the same unit.
    function deployedEnough(Guardrails memory g, uint256 deployedValue, uint256 idleValue)
        internal
        pure
        returns (bool)
    {
        if (g.minDeployedBps == 0) return true;
        uint256 total = deployedValue + idleValue;
        if (total == 0) return false;
        return FullMath.mulDiv(deployedValue, 10_000, total) >= g.minDeployedBps;
    }

    /// @notice Daily rate limit. Returns the counters to store if the move is allowed.
    function rate(Guardrails memory g, uint32 lastMoveDay, uint16 movesToday, uint256 timestamp)
        internal
        pure
        returns (bool ok, uint32 day, uint16 moves)
    {
        // casting to 'uint32' is safe because unix timestamps in days stay < 2^32 for >11M years
        // forge-lint: disable-next-line(unsafe-typecast)
        day = uint32(timestamp / 1 days);
        moves = day == lastMoveDay ? movesToday : 0;
        ok = moves < g.maxMovesPerDay;
        if (ok) moves += 1;
    }

    /// @notice Whether the decision tick is within the LP's allowed deviation from the telemetry TWAP.
    /// @dev Zero `maxTwapDeviation` disables the check.
    function withinTwap(Guardrails memory g, int24 tick, int24 twap) internal pure returns (bool) {
        if (g.maxTwapDeviation == 0) return true;
        int256 diff = int256(tick) - int256(twap);
        if (diff < 0) diff = -diff;
        return diff <= int256(g.maxTwapDeviation);
    }
}
