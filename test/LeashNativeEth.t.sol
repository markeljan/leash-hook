// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {CurrencyLibrary} from "@uniswap/v4-core/src/types/Currency.sol";
import {ModifyLiquidityParams, SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {PoolSwapTest} from "@uniswap/v4-core/src/test/PoolSwapTest.sol";

import {LeashHook} from "../src/LeashHook.sol";
import {LeashFixture} from "./utils/LeashFixture.sol";

contract LeashNativeEthTest is LeashFixture {
    function setUp() public override {
        super.setUp();
        (nativeKey,) = initPool(CurrencyLibrary.ADDRESS_ZERO, currency1, key.hooks, 3000, SQRT_PRICE_1_1);
        vm.deal(address(this), 1_000 ether);
        modifyLiquidityRouter.modifyLiquidity{value: 300 ether}(
            nativeKey,
            ModifyLiquidityParams({tickLower: -6000, tickUpper: 6000, liquidityDelta: 1_000 ether, salt: 0}),
            ZERO_BYTES
        );
        vm.deal(lp, 100 ether);
    }

    function test_nativeDepositReturnsIdleEthOnWithdrawal() public {
        uint256 nativeAmount = DEPOSIT + 1 ether;
        uint256 lpEthBefore = lp.balance;
        uint256 lpTokenBefore = _balance(currency1, lp);
        uint256 managerEthBefore = address(manager).balance;
        vm.prank(lp);
        uint256 id =
            hook.deposit{value: nativeAmount}(nativeKey, hold, _rails(), LOWER, UPPER, nativeAmount, DEPOSIT, false);

        LeashHook.Position memory position = hook.getPosition(id);
        assertEq(position.owner, lp);
        assertGe(position.idle0, 1 ether);
        assertEq(address(hook).balance, position.idle0);
        assertEq(address(manager).balance - managerEthBefore, nativeAmount - position.idle0);
        assertEq(lpEthBefore - lp.balance, nativeAmount);
        assertEq(lpTokenBefore - _balance(currency1, lp), DEPOSIT);

        vm.expectRevert(LeashHook.NotOwner.selector);
        hook.withdraw(id);
        vm.prank(lp);
        (uint256 ethReturned, uint256 tokenReturned) = hook.withdraw(id);

        assertApproxEqAbs(ethReturned, nativeAmount, 2, "native principal and idle change");
        assertApproxEqAbs(tokenReturned, DEPOSIT, 2, "token principal");
        assertEq(lp.balance, lpEthBefore - nativeAmount + ethReturned);
        assertEq(_balance(currency1, lp), lpTokenBefore - DEPOSIT + tokenReturned);
        assertEq(address(hook).balance, 0);
        assertEq(hook.getPosition(id).owner, address(0));
    }

    function test_nativeDepositRequiresExactValue() public {
        vm.startPrank(lp);
        vm.expectRevert(LeashHook.BadValue.selector);
        hook.deposit{value: DEPOSIT - 1}(nativeKey, hold, _rails(), LOWER, UPPER, DEPOSIT, DEPOSIT, false);
        vm.expectRevert(LeashHook.BadValue.selector);
        hook.deposit{value: DEPOSIT + 1}(nativeKey, hold, _rails(), LOWER, UPPER, DEPOSIT, DEPOSIT, false);
        vm.stopPrank();
    }

    function test_nativePositionRebalancesAndPaysEarnedEthFee() public {
        vm.prank(lp);
        uint256 id = hook.deposit{value: DEPOSIT}(nativeKey, trailing, _rails(), LOWER, UPPER, DEPOSIT, DEPOSIT, false);
        _swapTo(-310, true);
        _poke(id);

        LeashHook.Position memory position = hook.getPosition(id);
        assertEq(position.owner, lp);
        assertEq(position.tickLower, -300);
        assertEq(position.tickUpper, -60);
        assertGt(position.liquidity, 0);

        // Re-enter the moved range, earning fees outside the original range.
        _swapTo(-130, false);
        _swapTo(-310, true);
        (uint256 actual, uint256 benchmark) = hook.performance(id);
        assertGt(actual, benchmark);
        uint256 ethBefore = lp.balance;
        uint256 tokensBefore = _balance(currency1, lp);
        vm.prank(lp);
        (uint256 ethReturned, uint256 tokenReturned) = hook.withdraw(id);
        assertGt(ethReturned, 0);
        assertEq(lp.balance - ethBefore, ethReturned);
        assertEq(_balance(currency1, lp) - tokensBefore, tokenReturned);

        uint256 nativeFee = hook.owed(author, nativeKey.currency0);
        assertGt(nativeFee, 0);
        assertEq(address(hook).balance, nativeFee);
        uint256 authorEthBefore = author.balance;
        vm.prank(author);
        assertEq(hook.claim(nativeKey.currency0), nativeFee);
        assertEq(author.balance - authorEthBefore, nativeFee);
        assertEq(hook.owed(author, nativeKey.currency0), 0);
        assertEq(address(hook).balance, 0);
    }

    function test_nativePositionAutoRebalancesKeeperlesslyInAfterSwap() public {
        vm.prank(lp);
        uint256 id = hook.deposit{value: DEPOSIT}(nativeKey, trailing, _rails(), LOWER, UPPER, DEPOSIT, DEPOSIT, true);
        assertTrue(hook.isAutoRebalance(id));

        // Block 1: price leaves downward. Same-block protection keeps position untouched in block 1.
        _swapTo(-310, true);
        assertEq(hook.getPosition(id).tickLower, LOWER);

        // Block 2: next organic swap confirms closed block -310 and auto-rebalances without poke().
        _swapTo(-300, false);
        LeashHook.Position memory position = hook.getPosition(id);
        assertEq(position.tickLower, -300, "auto-rebalanced inside afterSwap");
        assertEq(position.tickUpper, -60);
        assertGt(position.liquidity, 0);

        // Clean withdrawal returns funds and removes position from auto queue.
        vm.prank(lp);
        hook.withdraw(id);
        assertFalse(hook.isAutoRebalance(id));
    }

    function _swapTo(int24 target, bool nativeIn) internal {
        skip(12);
        swapRouter.swap{value: nativeIn ? 100 ether : 0}(
            nativeKey,
            SwapParams({
                zeroForOne: nativeIn,
                amountSpecified: -100 ether,
                sqrtPriceLimitX96: TickMath.getSqrtPriceAtTick(target)
            }),
            PoolSwapTest.TestSettings({takeClaims: false, settleUsingBurn: false}),
            ZERO_BYTES
        );
    }
}
