// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {Position as V4Position} from "@uniswap/v4-core/src/libraries/Position.sol";

import {LeashFixture} from "./utils/LeashFixture.sol";
import {EvilStrategy} from "./mocks/EvilStrategy.sol";
import {LeashHook} from "../src/LeashHook.sol";
import {IStrategy} from "../src/interfaces/IStrategy.sol";
import {Guardrails} from "../src/types/LeashTypes.sol";
import {Telemetry} from "../src/libraries/Telemetry.sol";

contract LeashHookTest is LeashFixture {
    using StateLibrary for IPoolManager;

    // ───────────────────────────── telemetry ──────────────────────────

    function test_telemetry_startsAtInitialize() public view {
        assertEq(hook.observationCount(poolId), 1);
        Telemetry.Observation[] memory obs = hook.observe(poolId, 8);
        assertEq(obs.length, 1);
        assertEq(obs[0].tick, 0);
    }

    function test_telemetry_oneEntryPerTimestamp() public {
        skip(12);
        _moveTo(50);
        _moveTo(90);
        assertEq(hook.observationCount(poolId), 2, "same-second swaps share a slot");

        Telemetry.Observation[] memory obs = hook.observe(poolId, 8);
        assertEq(obs[1].tick, 90, "slot holds the end-of-block tick");
        assertGt(obs[1].feeGrowth1X64, obs[0].feeGrowth1X64, "fee growth recorded");
        assertEq(obs[1].timestamp, obs[0].timestamp + 12);
    }

    function test_telemetry_wrapsAtCardinality() public {
        uint256 n = uint256(hook.CARDINALITY()) + 5;
        for (uint256 i; i < n; ++i) {
            _step(i % 2 == 0 ? int24(30) : int24(-30));
        }
        assertEq(hook.observationCount(poolId), hook.CARDINALITY());
        Telemetry.Observation[] memory obs = hook.observe(poolId, hook.CARDINALITY());
        assertEq(obs.length, hook.CARDINALITY());
        assertEq(obs[obs.length - 1].timestamp, block.timestamp, "newest is last");
        assertEq(obs[0].timestamp + 12 * (obs.length - 1), block.timestamp, "oldest entries were overwritten");
    }

    // ────────────────────────────── deposit ───────────────────────────

    function test_deposit_placesLiquidityAndBenchmark() public {
        uint256 id = _deposit(trailing, _rails());
        LeashHook.Position memory p = hook.getPosition(id);

        assertEq(p.owner, lp);
        assertEq(address(p.strategy), address(trailing));
        assertEq(p.tickLower, LOWER);
        assertEq(p.tickUpper, UPPER);
        assertGt(p.liquidity, 0);
        assertEq(p.benchLiquidity, p.liquidity);
        assertEq(p.benchLower, LOWER);
        assertEq(p.benchUpper, UPPER);

        // The hook owns the liquidity in the PoolManager under the position's own salt.
        bytes32 positionKey = V4Position.calculatePositionKey(address(hook), LOWER, UPPER, bytes32(id));
        assertEq(manager.getPositionLiquidity(poolId, positionKey), p.liquidity);

        // At price 1 a symmetric range uses both tokens almost fully.
        assertLt(p.idle0, 1e6);
        assertLt(p.idle1, 1e6);
        assertEq(_balance(currency0, lp), 1_000 ether - DEPOSIT);

        (uint256 actual, uint256 bench) = hook.performance(id);
        assertApproxEqAbs(actual, bench, 10, "fresh position sits on its benchmark");
    }

    function test_deposit_revertsForUnregisteredStrategy() public {
        vm.prank(lp);
        vm.expectRevert(LeashHook.UnknownStrategy.selector);
        hook.deposit(key, IStrategy(address(0xdead)), _rails(), LOWER, UPPER, DEPOSIT, DEPOSIT);
    }

    function test_deposit_revertsWhenRangeBreaksOwnGuardrails() public {
        Guardrails memory rails = _rails();
        rails.maxWidth = 120;
        vm.prank(lp);
        vm.expectRevert(LeashHook.GuardrailViolated.selector);
        hook.deposit(key, trailing, rails, LOWER, UPPER, DEPOSIT, DEPOSIT);
    }

    function test_registerStrategy_capsFee() public {
        EvilStrategy s = new EvilStrategy();
        vm.expectRevert(LeashHook.FeeTooHigh.selector);
        hook.registerStrategy(s, 2_001);
    }

    // ───────────────────────────── rebalance ──────────────────────────

    function test_poke_nothingToDoWhileInRange() public {
        uint256 id = _deposit(trailing, _rails());
        _step(60);
        skip(12);
        vm.expectRevert(LeashHook.NothingToDo.selector);
        hook.poke(id);
    }

    function test_poke_trailsPriceWithoutSwapping() public {
        uint256 id = _deposit(trailing, _rails());
        _step(310);
        skip(12);

        (bool move, bool allowed, int24 lower, int24 upper) = hook.previewPoke(id);
        assertTrue(move);
        assertTrue(allowed);
        assertEq(lower, 60);
        assertEq(upper, 300);

        int24 tickBefore = _tick();
        vm.prank(makeAddr("anyone"));
        hook.poke(id);

        LeashHook.Position memory p = hook.getPosition(id);
        assertEq(p.tickLower, 60);
        assertEq(p.tickUpper, 300);
        assertGt(p.liquidity, 0, "all-token1 inventory is redeployed just under the price");
        assertEq(_tick(), tickBefore, "moving a range never moves the price");

        // The benchmark stays where the LP started.
        assertEq(p.benchLower, LOWER);
        assertEq(p.benchUpper, UPPER);
    }

    function test_poke_stepIsClampedByMaxDrift() public {
        Guardrails memory rails = _rails();
        rails.maxDrift = 60;
        uint256 id = _deposit(trailing, rails);
        _step(310);

        _poke(id);
        LeashHook.Position memory p = hook.getPosition(id);
        assertEq(p.tickLower, LOWER + 60, "strategy takes the largest step the LP allows");
        assertEq(p.tickUpper, UPPER + 60);
    }

    function test_poke_rateLimitedPerDay() public {
        Guardrails memory rails = _rails();
        rails.maxDrift = 60;
        rails.maxMovesPerDay = 2;
        uint256 id = _deposit(trailing, rails);
        _step(310);

        _poke(id);
        _poke(id);
        skip(12);
        vm.expectRevert(LeashHook.RateLimited.selector);
        hook.poke(id);

        skip(1 days);
        _poke(id);
        assertEq(hook.getPosition(id).tickLower, LOWER + 180);
    }

    function test_poke_guardrailsStopARogueStrategy() public {
        EvilStrategy evil = new EvilStrategy();
        hook.registerStrategy(evil, 0);
        uint256 id = _deposit(evil, _rails());
        skip(12);

        // Too far.
        evil.set(6000, 6240);
        vm.expectRevert(LeashHook.GuardrailViolated.selector);
        hook.poke(id);

        // Too wide.
        evil.set(-600, 600);
        vm.expectRevert(LeashHook.GuardrailViolated.selector);
        hook.poke(id);

        // Off the tick grid.
        evil.set(-100, 100);
        vm.expectRevert(LeashHook.GuardrailViolated.selector);
        hook.poke(id);

        // The LP can still leave with their tokens.
        vm.prank(lp);
        (uint256 out0, uint256 out1) = hook.withdraw(id);
        assertGt(out0 + out1, 0);
    }

    function test_poke_cannotParkPositionIdle() public {
        EvilStrategy evil = new EvilStrategy();
        hook.registerStrategy(evil, 0);
        // Deposit with spare token1 so the position has some of both tokens to place.
        vm.prank(lp);
        uint256 id = hook.deposit(key, evil, _rails(), LOWER, UPPER, DEPOSIT, DEPOSIT + 1 ether);

        // Price falls out of the range. The position is now nearly all token0.
        _step(-310);
        skip(12);

        // A range that sits within the rails but that only the spare token1 can fund.
        evil.set(-540, -300);
        vm.expectRevert(LeashHook.Underdeployed.selector);
        hook.poke(id);

        // With the check switched off by the LP, the same move goes through.
        Guardrails memory rails = _rails();
        rails.minDeployedBps = 0;
        vm.prank(lp);
        hook.setGuardrails(id, rails);
        hook.poke(id);
        assertEq(hook.getPosition(id).tickLower, -540);
    }

    function test_poke_ignoresSameBlockPrice() public {
        uint256 id = _deposit(trailing, _rails());

        // A swap in this block pushes price out of range. The strategy still sees the last closed block.
        _step(310);
        vm.expectRevert(LeashHook.NothingToDo.selector);
        hook.poke(id);

        // One block later the move is visible.
        skip(12);
        hook.poke(id);
        assertEq(hook.getPosition(id).tickLower, 60);
    }

    function test_deposit_revertsWhenUnfundable() public {
        // An in-range position needs both tokens.
        vm.prank(lp);
        vm.expectRevert(LeashHook.ZeroLiquidity.selector);
        hook.deposit(key, trailing, _rails(), LOWER, UPPER, 0, DEPOSIT);
    }

    function test_setGuardrails_onlyOwner() public {
        uint256 id = _deposit(trailing, _rails());
        Guardrails memory rails = _rails();
        rails.maxMovesPerDay = 0;

        vm.expectRevert(LeashHook.NotOwner.selector);
        hook.setGuardrails(id, rails);

        vm.prank(lp);
        hook.setGuardrails(id, rails);
        _step(310);
        skip(12);
        vm.expectRevert(LeashHook.RateLimited.selector);
        hook.poke(id);
    }

    // ─────────────────────── withdraw and fees ────────────────────────

    function test_withdraw_onlyOwner() public {
        uint256 id = _deposit(trailing, _rails());
        vm.expectRevert(LeashHook.NotOwner.selector);
        hook.withdraw(id);
    }

    function test_withdraw_untouchedPositionPaysNoFee() public {
        uint256 id = _deposit(trailing, _rails());
        _step(60);
        _step(-60);
        _step(10);

        vm.prank(lp);
        (uint256 out0, uint256 out1) = hook.withdraw(id);

        assertLe(hook.owed(author, currency0), 1, "no outperformance, no fee");
        assertLe(hook.owed(author, currency1), 1);
        assertEq(_balance(currency0, lp), 1_000 ether - DEPOSIT + out0);
        assertEq(_balance(currency1, lp), 1_000 ether - DEPOSIT + out1);
        assertEq(hook.getPosition(id).owner, address(0), "position is gone");

        (,, uint40 wins,) = hook.strategies(trailing);
        assertEq(wins, 0);
    }

    function test_withdraw_chargesFeeOnlyOnOutperformance() public {
        uint256 id = _deposit(trailing, _rails());

        // Price leaves the range upward. The position is now all token1 and earning nothing.
        _step(310);
        _poke(id);

        // Price chops between 130 and 310. The moved range [60, 300) earns on every pass.
        // The original range [-120, 120) is never touched again.
        for (uint256 i; i < 4; ++i) {
            _step(130);
            _step(310);
        }

        (uint256 actual, uint256 bench) = hook.performance(id);
        assertGt(actual, bench, "trailing beat holding");

        vm.prank(lp);
        (uint256 out0, uint256 out1) = hook.withdraw(id);

        uint256 fee0 = hook.owed(author, currency0);
        uint256 fee1 = hook.owed(author, currency1);
        assertGt(fee0 + fee1, 0, "author earned a performance fee");

        // Fee is 10% of the excess, so the LP keeps at least the benchmark plus 90% of the excess.
        uint256 excess = actual - bench;
        uint256 lpValue = _valueIn1(out0, out1);
        assertApproxEqRel(lpValue, bench + excess * 9 / 10, 1e12);

        (,, uint40 wins, uint40 losses) = hook.strategies(trailing);
        assertEq(wins, 1);
        assertEq(losses, 0);

        // Author claims.
        vm.startPrank(author);
        hook.claim(currency0);
        hook.claim(currency1);
        vm.stopPrank();
        assertEq(_balance(currency0, author), fee0);
        assertEq(_balance(currency1, author), fee1);
        assertEq(hook.owed(author, currency1), 0);
    }

    function test_withdraw_noFeeWhenStrategyUnderperforms() public {
        uint256 id = _deposit(trailing, _rails());

        // Trail the price up, then price falls straight back through the moved range and keeps
        // going. The moved range bought token0 at higher prices than the original range would have.
        _step(310);
        _poke(id);
        _step(-310);

        (uint256 actual, uint256 bench) = hook.performance(id);
        assertLt(actual, bench, "trailing lost to holding on this path");

        vm.prank(lp);
        hook.withdraw(id);
        assertEq(hook.owed(author, currency0), 0);
        assertEq(hook.owed(author, currency1), 0);
        (,,, uint40 losses) = hook.strategies(trailing);
        assertEq(losses, 1);
    }

    // ────────────────────────────── migrate ───────────────────────────

    function test_migrate_settlesAndRestartsBenchmark() public {
        uint256 id = _deposit(trailing, _rails());
        _step(310);
        _poke(id);
        for (uint256 i; i < 3; ++i) {
            _step(130);
            _step(310);
        }

        vm.prank(lp);
        hook.migrate(id, hold);

        LeashHook.Position memory p = hook.getPosition(id);
        assertEq(address(p.strategy), address(hold));
        assertEq(p.tickLower, 60, "range is kept");
        assertEq(p.benchLower, 60, "benchmark restarts at the current range");
        assertEq(p.benchUpper, 300);
        assertEq(p.benchLiquidity, p.liquidity);
        assertGt(hook.owed(author, currency0) + hook.owed(author, currency1), 0, "outgoing strategy was paid");

        (uint256 actual, uint256 bench) = hook.performance(id);
        assertApproxEqAbs(actual, bench, 10, "new strategy starts level");

        skip(12);
        vm.expectRevert(LeashHook.NothingToDo.selector);
        hook.poke(id);
    }

    function test_migrate_onlyOwnerAndRegistered() public {
        uint256 id = _deposit(trailing, _rails());
        vm.expectRevert(LeashHook.NotOwner.selector);
        hook.migrate(id, hold);

        vm.prank(lp);
        vm.expectRevert(LeashHook.UnknownStrategy.selector);
        hook.migrate(id, IStrategy(address(0xdead)));
    }

    // ───────────────────────────── helpers ────────────────────────────

    function _valueIn1(uint256 amount0, uint256 amount1) internal view returns (uint256) {
        (uint160 sqrtPriceX96,,,) = manager.getSlot0(poolId);
        uint256 price = uint256(sqrtPriceX96) * sqrtPriceX96 >> 96;
        return amount1 + (amount0 * price >> 96);
    }
}
