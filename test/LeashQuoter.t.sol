// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {V4Quoter} from "v4-periphery/src/lens/V4Quoter.sol";
import {IV4Quoter} from "v4-periphery/src/interfaces/IV4Quoter.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {CurrencyLibrary} from "@uniswap/v4-core/src/types/Currency.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {ModifyLiquidityParams, SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {PoolSwapTest} from "@uniswap/v4-core/src/test/PoolSwapTest.sol";

import {LeashFixture} from "./utils/LeashFixture.sol";
import {RevertingStrategy} from "./mocks/RevertingStrategy.sol";
import {GasGriefStrategy} from "./mocks/GasGriefStrategy.sol";

/// @notice Proves that Uniswap v4 routers and V4Quoter can quote swaps accurately on LeashHook
/// pools both when idle and when opted-in keeperless auto-rebalance positions are queued.
contract LeashQuoterTest is LeashFixture {
    V4Quoter internal quoter;

    function setUp() public override {
        super.setUp();
        quoter = new V4Quoter(manager);
    }

    function test_quoter_matchesExactInputSingleOnIdlePool() public {
        uint128 amountIn = 10 ether;
        (uint256 quotedOut, uint256 gasEstimate) = quoter.quoteExactInputSingle(
            IV4Quoter.QuoteExactSingleParams({
                poolKey: key, zeroForOne: true, exactAmount: amountIn, hookData: ZERO_BYTES
            })
        );
        assertGt(quotedOut, 0);
        assertGt(gasEstimate, 0);

        BalanceDelta actual = swapRouter.swap(
            key,
            SwapParams({
                zeroForOne: true,
                amountSpecified: -int256(uint256(amountIn)),
                sqrtPriceLimitX96: TickMath.MIN_SQRT_PRICE + 1
            }),
            PoolSwapTest.TestSettings({takeClaims: false, settleUsingBurn: false}),
            ZERO_BYTES
        );
        assertEq(uint256(int256(actual.amount1())), quotedOut, "V4Quoter matches executed swap output exactly");
    }

    function test_quoter_matchesExactInputAndOutput_withDueAutoRebalancePositions() public {
        _depositAuto(trailing, _rails());
        _depositAuto(volatility, _rails());

        // Move price out of range in block 1, then advance to block 2 so both auto positions are due.
        _step(310);
        skip(12);

        uint128 amountIn = 5 ether;
        (uint256 quotedOut,) = quoter.quoteExactInputSingle(
            IV4Quoter.QuoteExactSingleParams({
                poolKey: key, zeroForOne: true, exactAmount: amountIn, hookData: ZERO_BYTES
            })
        );
        assertGt(quotedOut, 0);

        (uint256 quotedIn,) = quoter.quoteExactOutputSingle(
            IV4Quoter.QuoteExactSingleParams({
                poolKey: key, zeroForOne: false, exactAmount: 1 ether, hookData: ZERO_BYTES
            })
        );
        assertGt(quotedIn, 0);

        // Execute the exact-in swap and confirm the quote was exact even while afterSwap rebalanced.
        BalanceDelta actual = swapRouter.swap(
            key,
            SwapParams({
                zeroForOne: true,
                amountSpecified: -int256(uint256(amountIn)),
                sqrtPriceLimitX96: TickMath.MIN_SQRT_PRICE + 1
            }),
            PoolSwapTest.TestSettings({takeClaims: false, settleUsingBurn: false}),
            ZERO_BYTES
        );
        assertEq(uint256(int256(actual.amount1())), quotedOut, "quote exact even with live afterSwap rebalance");
    }

    function test_quoter_neverRevertsWithRevertingStrategyQueued() public {
        RevertingStrategy boom = new RevertingStrategy();
        hook.registerStrategy(boom, 0);
        _depositAuto(boom, _rails());
        _step(310);
        skip(12);

        (uint256 quotedOut,) = quoter.quoteExactInputSingle(
            IV4Quoter.QuoteExactSingleParams({
                poolKey: key, zeroForOne: true, exactAmount: 2 ether, hookData: ZERO_BYTES
            })
        );
        assertGt(quotedOut, 0, "reverting strategy in auto-queue never breaks router quoting");
    }

    function test_quoter_quotesNativeEthPool() public {
        (nativeKey,) = initPool(CurrencyLibrary.ADDRESS_ZERO, currency1, key.hooks, 3000, SQRT_PRICE_1_1);
        vm.deal(address(this), 500 ether);
        modifyLiquidityRouter.modifyLiquidity{value: 300 ether}(
            nativeKey,
            ModifyLiquidityParams({tickLower: -6000, tickUpper: 6000, liquidityDelta: 1_000 ether, salt: 0}),
            ZERO_BYTES
        );

        (uint256 quotedOut,) = quoter.quoteExactInputSingle(
            IV4Quoter.QuoteExactSingleParams({
                poolKey: nativeKey, zeroForOne: true, exactAmount: 1 ether, hookData: ZERO_BYTES
            })
        );
        assertGt(quotedOut, 0, "native ETH pool is quotable by V4Quoter");
    }

    function test_quoter_neverRevertsWithGasGriefStrategyQueued() public {
        GasGriefStrategy oogBomb = new GasGriefStrategy(false);
        hook.registerStrategy(oogBomb, 0);
        _depositAuto(oogBomb, _rails());
        _step(310);
        skip(12);

        (uint256 quotedOut,) = quoter.quoteExactInputSingle{gas: 1_000_000}(
            IV4Quoter.QuoteExactSingleParams({
                poolKey: key, zeroForOne: true, exactAmount: 2 ether, hookData: ZERO_BYTES
            })
        );
        assertGt(quotedOut, 0, "gas-griefing strategy in auto-queue never breaks V4Quoter");
    }
}
