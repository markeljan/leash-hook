// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {SqrtPriceMath} from "@uniswap/v4-core/src/libraries/SqrtPriceMath.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {FixedPoint96} from "@uniswap/v4-core/src/libraries/FixedPoint96.sol";
import {LiquidityAmounts} from "v4-periphery/src/libraries/LiquidityAmounts.sol";

/// @title RangeMath
/// @notice Token amounts, liquidity, and valuation for a single range.
library RangeMath {
    /// @notice Token amounts held by `liquidity` in a range at a given price, rounded down.
    function amountsFor(uint160 sqrtPriceX96, int24 tickLower, int24 tickUpper, uint128 liquidity)
        internal
        pure
        returns (uint256 amount0, uint256 amount1)
    {
        if (liquidity == 0) return (0, 0);
        uint160 a = TickMath.getSqrtPriceAtTick(tickLower);
        uint160 b = TickMath.getSqrtPriceAtTick(tickUpper);
        if (sqrtPriceX96 <= a) {
            amount0 = SqrtPriceMath.getAmount0Delta(a, b, liquidity, false);
        } else if (sqrtPriceX96 < b) {
            amount0 = SqrtPriceMath.getAmount0Delta(sqrtPriceX96, b, liquidity, false);
            amount1 = SqrtPriceMath.getAmount1Delta(a, sqrtPriceX96, liquidity, false);
        } else {
            amount1 = SqrtPriceMath.getAmount1Delta(a, b, liquidity, false);
        }
    }

    /// @notice The most liquidity that the given amounts can fund in a range at a given price.
    function liquidityFor(uint160 sqrtPriceX96, int24 tickLower, int24 tickUpper, uint256 amount0, uint256 amount1)
        internal
        pure
        returns (uint128)
    {
        return LiquidityAmounts.getLiquidityForAmounts(
            sqrtPriceX96,
            TickMath.getSqrtPriceAtTick(tickLower),
            TickMath.getSqrtPriceAtTick(tickUpper),
            amount0,
            amount1
        );
    }

    /// @notice Value of a pair of amounts, denominated in token1 at the given price.
    function valueIn1(uint160 sqrtPriceX96, uint256 amount0, uint256 amount1) internal pure returns (uint256) {
        uint256 inToken1 =
            FullMath.mulDiv(FullMath.mulDiv(amount0, sqrtPriceX96, FixedPoint96.Q96), sqrtPriceX96, FixedPoint96.Q96);
        return amount1 + inToken1;
    }
}
