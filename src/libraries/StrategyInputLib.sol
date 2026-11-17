// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Guardrails, StrategyInput} from "../types/LeashTypes.sol";
import {Telemetry} from "./Telemetry.sol";

/// @title StrategyInputLib
/// @notice Builds the exact input a strategy sees. Shared by the hook and the backtester
/// so that a replayed decision gets the same bytes as the live one did.
library StrategyInputLib {
    /// @notice How many recent observations a strategy is shown.
    uint16 internal constant LOOKBACK = 8;

    /// @param obs Observations, oldest first.
    /// @param end Index of the observation treated as "now".
    function build(
        Telemetry.Observation[] memory obs,
        uint256 end,
        int24 tickLower,
        int24 tickUpper,
        int24 tickSpacing,
        Guardrails memory rails
    ) internal pure returns (StrategyInput memory input) {
        uint256 n = end + 1 < LOOKBACK ? end + 1 : LOOKBACK;
        int24[] memory ticks = new int24[](n);
        uint32[] memory timestamps = new uint32[](n);
        uint256 start = end + 1 - n;
        for (uint256 i; i < n; ++i) {
            ticks[i] = obs[start + i].tick;
            timestamps[i] = obs[start + i].timestamp;
        }
        input = StrategyInput({
            tick: obs[end].tick,
            tickSpacing: tickSpacing,
            tickLower: tickLower,
            tickUpper: tickUpper,
            timestamp: obs[end].timestamp,
            rails: rails,
            ticks: ticks,
            timestamps: timestamps
        });
    }
}
