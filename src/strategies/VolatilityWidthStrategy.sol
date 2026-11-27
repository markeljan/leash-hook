// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {IStrategy} from "../interfaces/IStrategy.sol";
import {StrategyInput} from "../types/LeashTypes.sol";
import {GuardrailsLib} from "../libraries/GuardrailsLib.sol";

/// @title VolatilityWidthStrategy
/// @notice Reads the recent tick history in `StrategyInput.ticks` to size the range width to
/// realised tick volatility: tightens in calm regimes for denser fees, widens in turbulent
/// regimes to reduce whipsaw impermanent loss, and trails price without swapping when exited.
///
/// @dev Stateless and pure: reads only `input`, so on-chain backtests are 100% faithful.
contract VolatilityWidthStrategy is IStrategy {
    /// @notice Multiplier converting mean absolute tick step into target range width.
    int24 public constant VOL_MULTIPLIER = 2;

    function nextRange(StrategyInput calldata input) external pure returns (bool, int24, int24) {
        int24 spacing = input.tickSpacing;
        int24 lower = input.tickLower;
        int24 upper = input.tickUpper;
        int256 sp = int256(spacing);
        int256 minTick = int256(TickMath.minUsableTick(spacing));
        int256 maxTick = int256(TickMath.maxUsableTick(spacing));
        int256 currentWidth = int256(upper) - int256(lower);
        int256 targetWidth = _targetWidth(input, sp, currentWidth, maxTick - minTick);

        int256 targetLower;
        int256 targetUpper;
        int256 maxDrift = int256(input.rails.maxDrift);
        int256 oldSum = int256(lower) + int256(upper);

        if (input.tick >= upper) {
            // Exited upward: inventory is all token1, so anchor immediately under current price.
            int256 anchor = _floor(int256(input.tick), sp);
            targetUpper = anchor;
            targetLower = anchor - targetWidth;
            // If widening drags the centre behind oldCentre - maxDrift, trim width upward rather
            // than shifting targetUpper above anchor (which would require token0 we do not hold).
            int256 minLower = oldSum - 2 * maxDrift - targetUpper;
            if (targetLower < minLower) targetLower = _ceil(minLower, sp);
            if (targetLower < minTick) targetLower = minTick;
        } else if (input.tick < lower) {
            // Exited downward: inventory is all token0, so anchor immediately above current price.
            int256 anchor = _floor(int256(input.tick), sp) + sp;
            targetLower = anchor;
            targetUpper = anchor + targetWidth;
            // If widening drags the centre past oldCentre + maxDrift, trim width downward rather
            // than shifting targetLower below anchor (which would require token1 we do not hold).
            int256 maxUpper = oldSum + 2 * maxDrift - targetLower;
            if (targetUpper > maxUpper) targetUpper = _floor(maxUpper, sp);
            if (targetUpper > maxTick) targetUpper = maxTick;
        } else {
            // In range: only resize when realised volatility shifts target width meaningfully.
            int256 widthDiff = targetWidth > currentWidth ? targetWidth - currentWidth : currentWidth - targetWidth;
            if (widthDiff < 2 * sp) return (false, lower, upper);
            int256 base = _floor(int256(input.tick), sp);
            // forge-lint: disable-next-line(divide-before-multiply)
            int256 half = ((targetWidth / sp) / 2) * sp;
            targetLower = base - half;
            targetUpper = targetLower + targetWidth;
        }

        (targetLower, targetUpper) = _clampUsable(targetLower, targetUpper, minTick, maxTick);
        (targetLower, targetUpper) = _clampDrift(oldSum, targetLower, targetUpper, sp, maxDrift);

        if (targetLower < minTick || targetUpper > maxTick || targetLower >= targetUpper) {
            return (false, lower, upper);
        }

        // casting to 'int24' is safe because targetLower/targetUpper are clamped within [minTick, maxTick]
        // forge-lint: disable-next-line(unsafe-typecast)
        int24 newLower = int24(targetLower);
        // casting to 'int24' is safe because targetLower/targetUpper are clamped within [minTick, maxTick]
        // forge-lint: disable-next-line(unsafe-typecast)
        int24 newUpper = int24(targetUpper);

        if (newLower == lower && newUpper == upper) return (false, lower, upper);
        if (!GuardrailsLib.allows(input.rails, spacing, lower, upper, newLower, newUpper)) {
            return (false, lower, upper);
        }
        return (true, newLower, newUpper);
    }

    function _targetWidth(StrategyInput calldata input, int256 sp, int256 currentWidth, int256 maxUsableWidth)
        private
        pure
        returns (int256)
    {
        uint256 n = input.ticks.length;
        if (n < 2) return currentWidth;

        uint256 sumAbs = 0;
        for (uint256 i = 1; i < n; ++i) {
            int256 diff = int256(input.ticks[i]) - int256(input.ticks[i - 1]);
            // casting to 'uint256' is safe because the ternary guarantees a non-negative value
            // forge-lint: disable-next-line(unsafe-typecast)
            sumAbs += uint256(diff < 0 ? -diff : diff);
        }
        uint256 avgAbs = sumAbs / (n - 1);

        int256 minW = int256(input.rails.minWidth);
        int256 maxW = int256(input.rails.maxWidth);
        if (maxW > maxUsableWidth) maxW = maxUsableWidth;

        // casting to 'int256' is safe because avgAbs <= 2^24
        // forge-lint: disable-next-line(unsafe-typecast)
        int256 raw = minW + int256(avgAbs) * int256(VOL_MULTIPLIER);
        if (raw > maxW) raw = maxW;
        if (raw < minW) raw = minW;

        // Snap to a multiple of tickSpacing within [minW, maxW].
        // forge-lint: disable-next-line(divide-before-multiply)
        int256 snapped = ((raw + sp / 2) / sp) * sp;
        if (snapped < minW) snapped = _ceil(minW, sp);
        if (snapped > maxW) snapped = _floor(maxW, sp);
        if (snapped < minW || snapped > maxW || snapped <= 0) return currentWidth;
        return snapped;
    }

    function _clampDrift(int256 oldSum, int256 newLower, int256 newUpper, int256 sp, int256 maxDrift)
        private
        pure
        returns (int256, int256)
    {
        int256 drift2 = (newLower + newUpper) - oldSum;
        int256 limit2 = 2 * maxDrift;
        int256 step2 = 2 * sp;

        if (drift2 > limit2) {
            int256 excess = drift2 - limit2;
            // forge-lint: disable-next-line(divide-before-multiply)
            int256 shift = ((excess + step2 - 1) / step2) * sp;
            newLower -= shift;
            newUpper -= shift;
        } else if (drift2 < -limit2) {
            int256 excess = (-drift2) - limit2;
            // forge-lint: disable-next-line(divide-before-multiply)
            int256 shift = ((excess + step2 - 1) / step2) * sp;
            newLower += shift;
            newUpper += shift;
        }
        return (newLower, newUpper);
    }

    function _clampUsable(int256 lower, int256 upper, int256 minTick, int256 maxTick)
        private
        pure
        returns (int256, int256)
    {
        int256 width = upper - lower;
        if (lower < minTick) {
            lower = minTick;
            upper = minTick + width;
        }
        if (upper > maxTick) {
            upper = maxTick;
            lower = maxTick - width;
        }
        return (lower, upper);
    }

    function _floor(int256 tick, int256 sp) private pure returns (int256) {
        int256 q = tick / sp;
        if (tick % sp < 0) q -= 1;
        // forge-lint: disable-next-line(divide-before-multiply)
        return q * sp;
    }

    function _ceil(int256 tick, int256 sp) private pure returns (int256) {
        int256 q = tick / sp;
        if (tick % sp > 0) q += 1;
        // forge-lint: disable-next-line(divide-before-multiply)
        return q * sp;
    }
}
