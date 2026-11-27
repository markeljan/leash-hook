// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {LeashFixture} from "./utils/LeashFixture.sol";
import {EvilStrategy} from "./mocks/EvilStrategy.sol";
import {RevertingStrategy} from "./mocks/RevertingStrategy.sol";
import {GasGriefStrategy} from "./mocks/GasGriefStrategy.sol";
import {LeashHook} from "../src/LeashHook.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {PoolSwapTest} from "@uniswap/v4-core/src/test/PoolSwapTest.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";

contract LeashAutoRebalanceTest is LeashFixture {
    function test_autoRebalance_executesKeeperlesslyOnNextBlockSwap() public {
        uint256 id = _depositAuto(trailing, _rails());
        assertTrue(hook.isAutoRebalance(id));
        assertEq(hook.autoQueueLength(poolId), 1);
        assertEq(hook.autoQueueAt(poolId, 0), id);

        // Block 1: price exits upward. Because strategies only see closed blocks, the move does
        // not fire in the same block (anti-sandwich protection).
        _step(310);
        assertEq(hook.getPosition(id).tickLower, LOWER, "no same-block auto-rebalance");

        // Block 2: any organic swap while price remains above 300 sees closed block 310
        // and auto-rebalances without poke().
        _step(320);
        LeashHook.Position memory p = hook.getPosition(id);
        assertEq(p.tickLower, 60, "auto-rebalanced inside afterSwap");
        assertEq(p.tickUpper, 300);
        assertGt(p.liquidity, 0);
    }

    function test_autoRebalance_safelySkipsWhenSpotPullsBackIntoProposedRange() public {
        uint256 id = _depositAuto(trailing, _rails());
        // Block 1 exits to 310 (all token1). Block 2 pulls spot back to 290, which straddles
        // Trailing's proposed [60, 300]. Swap must succeed and leave position intact.
        _step(310);
        _step(290);
        assertEq(hook.getPosition(id).tickLower, LOWER, "unfundable move skipped without reverting swap");
    }

    function test_autoRebalance_respectsCapOfTwoAndRoundRobinFairness() public {
        uint256 id1 = _depositAuto(trailing, _rails());
        uint256 id2 = _depositAuto(trailing, _rails());
        uint256 id3 = _depositAuto(trailing, _rails());
        uint256 id4 = _depositAuto(trailing, _rails());
        assertEq(hook.autoQueueLength(poolId), 4);

        // Block 1: move price out of range.
        _step(310);
        assertEq(hook.getPosition(id1).tickLower, LOWER);
        assertEq(hook.getPosition(id2).tickLower, LOWER);
        assertEq(hook.getPosition(id3).tickLower, LOWER);
        assertEq(hook.getPosition(id4).tickLower, LOWER);

        // Block 2: swap triggers at most MAX_AUTO_REBALANCES_PER_SWAP (2) positions.
        _step(305);
        assertEq(hook.getPosition(id1).tickLower, 60, "first position rebalanced");
        assertEq(hook.getPosition(id2).tickLower, 60, "second position rebalanced");
        assertEq(hook.getPosition(id3).tickLower, LOWER, "third waited due to cap=2");
        assertEq(hook.getPosition(id4).tickLower, LOWER, "fourth waited due to cap=2");

        // Block 3: round-robin cursor resumes at position 3 and 4.
        _step(310);
        assertEq(hook.getPosition(id3).tickLower, 60, "third rebalanced on next swap");
        assertEq(hook.getPosition(id4).tickLower, 60, "fourth rebalanced on next swap");
    }

    function test_autoRebalance_rogueAndRevertingStrategyNeverRevertsSwaps() public {
        RevertingStrategy boom = new RevertingStrategy();
        EvilStrategy evil = new EvilStrategy();
        evil.set(6000, 6240); // violates maxDrift
        hook.registerStrategy(boom, 0);
        hook.registerStrategy(evil, 0);

        uint256 boomId = _depositAuto(boom, _rails());
        uint256 evilId = _depositAuto(evil, _rails());
        uint256 honestId = _depositAuto(trailing, _rails());

        // Block 1: price exits upward. Swaps must succeed despite reverting & rogue strategies.
        _step(310);
        // Block 2: next swap inspects boom (catches revert), evil (catches GuardrailViolated),
        // and still successfully auto-rebalances honestId!
        _step(320);

        assertEq(hook.getPosition(boomId).tickLower, LOWER, "reverting strategy skipped");
        assertEq(hook.getPosition(evilId).tickLower, LOWER, "rogue strategy blocked");
        assertEq(hook.getPosition(honestId).tickLower, 60, "honest strategy still auto-rebalanced");
    }

    function test_autoRebalance_toggleAndWithdrawSwapAndPopQueueIntegrity() public {
        uint256 id1 = _depositAuto(trailing, _rails());
        uint256 id2 = _depositAuto(trailing, _rails());
        uint256 id3 = _depositAuto(trailing, _rails());
        assertEq(hook.autoQueueLength(poolId), 3);

        // Non-owner cannot toggle.
        vm.expectRevert(LeashHook.NotOwner.selector);
        hook.setAutoRebalance(id1, false);

        // Idempotent enable does not duplicate.
        vm.prank(lp);
        hook.setAutoRebalance(id1, true);
        assertEq(hook.autoQueueLength(poolId), 3);

        // Disable middle element (swap-and-pop puts id3 at index 1).
        vm.prank(lp);
        hook.setAutoRebalance(id2, false);
        assertFalse(hook.isAutoRebalance(id2));
        assertEq(hook.autoQueueLength(poolId), 2);
        assertEq(hook.autoQueueAt(poolId, 0), id1);
        assertEq(hook.autoQueueAt(poolId, 1), id3);

        // Idempotent disable is a no-op.
        vm.prank(lp);
        hook.setAutoRebalance(id2, false);
        assertEq(hook.autoQueueLength(poolId), 2);

        // Withdraw head element removes it cleanly.
        vm.prank(lp);
        hook.withdraw(id1);
        assertFalse(hook.isAutoRebalance(id1));
        assertEq(hook.autoQueueLength(poolId), 1);
        assertEq(hook.autoQueueAt(poolId, 0), id3);

        // Re-enable id2 and withdraw id3.
        vm.startPrank(lp);
        hook.setAutoRebalance(id2, true);
        hook.withdraw(id3);
        vm.stopPrank();
        assertEq(hook.autoQueueLength(poolId), 1);
        assertEq(hook.autoQueueAt(poolId, 0), id2);
    }

    function test_tryAutoRebalance_revertsForExternalCaller() public {
        uint256 id = _depositAuto(trailing, _rails());
        vm.expectRevert(LeashHook.OnlySelf.selector);
        hook._tryAutoRebalance(id);
    }

    function test_autoRebalance_gasGriefAndReturnBombNeverRevertSwaps() public {
        GasGriefStrategy oogBomb = new GasGriefStrategy(false);
        GasGriefStrategy retBomb = new GasGriefStrategy(true);
        hook.registerStrategy(oogBomb, 0);
        hook.registerStrategy(retBomb, 0);

        uint256 oogId = _depositAuto(oogBomb, _rails());
        uint256 retId = _depositAuto(retBomb, _rails());
        uint256 honestId = _depositAuto(trailing, _rails());

        // Block 1 exits upward.
        _step(310);

        // Block 2: swap with bounded gas (1.2M) must not run out of gas despite both gas bombs,
        // and must still auto-rebalance the honest position behind them in the queue.
        skip(12);
        swapRouter.swap{gas: 1_200_000}(
            key,
            SwapParams({
                zeroForOne: false, amountSpecified: -1e24, sqrtPriceLimitX96: TickMath.getSqrtPriceAtTick(320)
            }),
            PoolSwapTest.TestSettings({takeClaims: false, settleUsingBurn: false}),
            ZERO_BYTES
        );

        assertEq(hook.getPosition(oogId).tickLower, LOWER, "OOG gas-bomb strategy skipped");
        assertEq(hook.getPosition(retId).tickLower, LOWER, "return-bomb strategy skipped");
        assertEq(hook.getPosition(honestId).tickLower, 60, "honest strategy still auto-rebalanced");
    }

    function test_autoRebalance_bareSwapGasRevertsSoEstimateGasCannotStarveDuePositions() public {
        uint256 trailingId = _depositAuto(trailing, _rails());
        uint256 volId = _depositAuto(volatility, _rails());

        // Block 1 exits upward so both opted-in positions are due on the next block's swap.
        _step(310);
        skip(12);

        // Bare-swap gas (220k) must revert rather than silently skipping due auto-rebalances,
        // ensuring RPC `eth_estimateGas` converges to the full gas needed to rebalance both.
        vm.expectRevert();
        swapRouter.swap{gas: 220_000}(
            key,
            SwapParams({
                zeroForOne: false, amountSpecified: -1e24, sqrtPriceLimitX96: TickMath.getSqrtPriceAtTick(320)
            }),
            PoolSwapTest.TestSettings({takeClaims: false, settleUsingBurn: false}),
            ZERO_BYTES
        );
        assertEq(hook.getPosition(trailingId).tickLower, LOWER, "failed bare-gas swap left state clean");
        assertEq(hook.getPosition(volId).tickLower, LOWER, "failed bare-gas swap left state clean");

        // With adequate gas, the same swap succeeds and auto-rebalances both due positions.
        swapRouter.swap{gas: 2_000_000}(
            key,
            SwapParams({
                zeroForOne: false, amountSpecified: -1e24, sqrtPriceLimitX96: TickMath.getSqrtPriceAtTick(320)
            }),
            PoolSwapTest.TestSettings({takeClaims: false, settleUsingBurn: false}),
            ZERO_BYTES
        );
        assertEq(_tick(), 320);
        assertEq(hook.getPosition(trailingId).tickLower, 60, "trailing auto-rebalanced");
        assertEq(hook.getPosition(trailingId).tickUpper, 300);
        assertTrue(
            hook.getPosition(volId).tickLower != LOWER || hook.getPosition(volId).tickUpper != UPPER,
            "volatility auto-rebalanced"
        );
    }

    function test_autoRebalance_gasBombStrictlyBoundedByStrategyCap() public {
        GasGriefStrategy oogBomb = new GasGriefStrategy(false);
        hook.registerStrategy(oogBomb, 0);
        _depositAuto(oogBomb, _rails());

        _step(310);
        skip(12);
        // Without STRATEGY_GAS_LIMIT, an OOG bomb would drain 63/64ths of 650k gas and revert settlement.
        swapRouter.swap{gas: 650_000}(
            key,
            SwapParams({
                zeroForOne: false, amountSpecified: -1e24, sqrtPriceLimitX96: TickMath.getSqrtPriceAtTick(320)
            }),
            PoolSwapTest.TestSettings({takeClaims: false, settleUsingBurn: false}),
            ZERO_BYTES
        );
        assertEq(_tick(), 320, "bounded gas cap prevents OOG bomb from reverting swap");
    }
}
