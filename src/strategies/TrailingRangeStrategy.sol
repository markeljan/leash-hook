// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IStrategy} from "../interfaces/IStrategy.sol";
import {StrategyInput} from "../types/LeashTypes.sol";

/// @title TrailingRangeStrategy
/// @notice When price leaves the range, slide the range (same width) so it sits right next to
/// the price on the side the position's tokens can fund.
///
/// A range above its price holds only token0, and a range below holds only token1. So after
/// price exits upward the position is all token1, and the only place it can be re-deployed
/// without swapping is just below the price. The range then earns as soon as price turns back,
/// where a position left behind would earn nothing until price travelled all the way home.
///
/// @dev Stateless and pure: reads only its input, so backtests of it are faithful.
contract TrailingRangeStrategy is IStrategy {
    function nextRange(StrategyInput calldata input) external pure returns (bool, int24, int24) {
        int24 spacing = input.tickSpacing;
        int24 lower = input.tickLower;
        int24 upper = input.tickUpper;

        int24 target;
        if (input.tick >= upper) {
            // Price is above the range. New upper edge sits at or just under the price.
            target = _floor(input.tick, spacing) - (upper - lower);
        } else if (input.tick < lower) {
            // Price is below the range. New lower edge sits just over the price.
            target = _floor(input.tick, spacing) + spacing;
        } else {
            return (false, lower, upper);
        }

        // Take as large a step as the LP's guardrails permit.
        int24 shift = target - lower;
        // forge-lint: disable-next-line(divide-before-multiply)
        int24 maxShift = (input.rails.maxDrift / spacing) * spacing;
        if (shift > maxShift) shift = maxShift;
        if (shift < -maxShift) shift = -maxShift;
        if (shift == 0) return (false, lower, upper);
        return (true, lower + shift, upper + shift);
    }

    function _floor(int24 tick, int24 spacing) private pure returns (int24) {
        int24 q = tick / spacing;
        if (tick % spacing < 0) q -= 1;
        // forge-lint: disable-next-line(divide-before-multiply)
        return q * spacing;
    }
}
