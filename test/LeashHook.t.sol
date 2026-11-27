// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {Position as V4Position} from "@uniswap/v4-core/src/libraries/Position.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId} from "@uniswap/v4-core/src/types/PoolId.sol";
import {ModifyLiquidityParams, SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {PoolSwapTest} from "@uniswap/v4-core/src/test/PoolSwapTest.sol";
import {MockERC20} from "solmate/src/test/utils/mocks/MockERC20.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";

import {LeashFixture} from "./utils/LeashFixture.sol";
import {EvilStrategy} from "./mocks/EvilStrategy.sol";
import {DemoPoolRouter} from "../script/DemoPoolRouter.sol";
import {LeashHook} from "../src/LeashHook.sol";
import {IStrategy} from "../src/interfaces/IStrategy.sol";
import {Guardrails} from "../src/types/LeashTypes.sol";
import {Telemetry} from "../src/libraries/Telemetry.sol";
import {RangeMath} from "../src/libraries/RangeMath.sol";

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
        assertEq(p.benchLiquidity, p.liquidity + 1);
        assertEq(p.benchLower, LOWER);
        assertEq(p.benchUpper, UPPER);
        assertFalse(hook.isAutoRebalance(id));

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
        hook.deposit(key, IStrategy(address(0xdead)), _rails(), LOWER, UPPER, DEPOSIT, DEPOSIT, false);
    }

    function test_deposit_revertsForUnknownPool() public {
        PoolKey memory fakeKey = key;
        fakeKey.fee = 500;
        vm.prank(lp);
        vm.expectRevert(LeashHook.UnknownPool.selector);
        hook.deposit(fakeKey, trailing, _rails(), LOWER, UPPER, DEPOSIT, DEPOSIT, false);
    }

    function test_deposit_revertsForBadGuardrails() public {
        Guardrails memory bad = _rails();
        bad.maxTwapDeviation = -1;
        vm.prank(lp);
        vm.expectRevert(LeashHook.BadGuardrails.selector);
        hook.deposit(key, trailing, bad, LOWER, UPPER, DEPOSIT, DEPOSIT, false);
    }

    function test_deposit_revertsWhenRangeBreaksOwnGuardrails() public {
        Guardrails memory rails = _rails();
        rails.maxWidth = 120;
        vm.prank(lp);
        vm.expectRevert(LeashHook.GuardrailViolated.selector);
        hook.deposit(key, trailing, rails, LOWER, UPPER, DEPOSIT, DEPOSIT, false);
    }

    function test_deposit_revertsWhenNonZeroEthSentForErc20Pool() public {
        vm.deal(lp, 1 ether);
        vm.prank(lp);
        vm.expectRevert(LeashHook.BadValue.selector);
        hook.deposit{value: 1 wei}(key, trailing, _rails(), LOWER, UPPER, DEPOSIT, DEPOSIT, false);
    }

    function test_registerStrategy_capsFeeAndRejectsDuplicates() public {
        EvilStrategy s = new EvilStrategy();
        vm.expectRevert(LeashHook.FeeTooHigh.selector);
        hook.registerStrategy(s, 2_001);

        vm.expectRevert(LeashHook.AlreadyRegistered.selector);
        hook.registerStrategy(trailing, 500);

        vm.expectRevert(LeashHook.UnknownStrategy.selector);
        hook.registerStrategy(IStrategy(address(0)), 0);

        vm.expectRevert(LeashHook.UnknownStrategy.selector);
        hook.registerStrategy(IStrategy(lp), 0);
    }

    // ───────────────────────────── rebalance ──────────────────────────

    function test_poke_revertsOnUnknownPositionAndNoClosedBlock() public {
        vm.expectRevert(LeashHook.UnknownPosition.selector);
        hook.poke(999);

        vm.expectRevert(LeashHook.UnknownPosition.selector);
        hook.previewPoke(999);

        vm.expectRevert(LeashHook.UnknownPosition.selector);
        hook.performance(999);

        // In the initialization block there is no earlier closed block yet.
        uint256 id = _deposit(trailing, _rails());
        vm.expectRevert(LeashHook.NoClosedBlock.selector);
        hook.poke(id);
    }

    function test_poke_nothingToDoWhileInRange() public {
        uint256 id = _deposit(trailing, _rails());
        _step(60);
        skip(12);
        (bool move, bool allowed,,) = hook.previewPoke(id);
        assertFalse(move);
        assertFalse(allowed);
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
        (bool move, bool allowed,,) = hook.previewPoke(id);
        assertTrue(move);
        assertFalse(allowed);
        vm.expectRevert(LeashHook.RateLimited.selector);
        hook.poke(id);

        skip(1 days);
        _poke(id);
        assertEq(hook.getPosition(id).tickLower, LOWER + 180);
    }

    function test_poke_blocksSpikeExceedingTwapDeviation_thenAllowsOnceSustained() public {
        Guardrails memory rails = _rails();
        rails.maxTwapDeviation = 300;
        uint256 id = _deposit(trailing, rails);

        // Sudden 1-block 900-tick spike.
        _step(900);
        skip(12);
        // TWAP over [0 for 12s, 900 for 12s] is 450 -> |900 - 450| = 450 > 300.
        (bool move, bool allowed,,) = hook.previewPoke(id);
        assertTrue(move);
        assertFalse(allowed, "preview reports blocked by TWAP deviation");
        vm.expectRevert(LeashHook.TwapDeviationExceeded.selector);
        hook.poke(id);

        // Once the new price sustains for 36 more seconds (48s total vs 12s at 0), TWAP = 720 -> |900 - 720| = 180 <= 300.
        skip(36);
        (move, allowed,,) = hook.previewPoke(id);
        assertTrue(move);
        assertTrue(allowed, "sustained move brings TWAP within guardrail");
        hook.poke(id);
        assertGt(hook.getPosition(id).tickLower, LOWER);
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
        uint256 id = hook.deposit(key, evil, _rails(), LOWER, UPPER, DEPOSIT, DEPOSIT + 1 ether, false);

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
        hook.deposit(key, trailing, _rails(), LOWER, UPPER, 0, DEPOSIT, false);
    }

    function test_setGuardrails_onlyOwnerAndValidatesRange() public {
        uint256 id = _deposit(trailing, _rails());
        Guardrails memory rails = _rails();
        rails.maxMovesPerDay = 0;

        vm.expectRevert(LeashHook.NotOwner.selector);
        hook.setGuardrails(id, rails);

        Guardrails memory bad = _rails();
        bad.minDeployedBps = 10_001;
        vm.prank(lp);
        vm.expectRevert(LeashHook.BadGuardrails.selector);
        hook.setGuardrails(id, bad);

        Guardrails memory tooNarrow = _rails();
        tooNarrow.maxWidth = 120;
        vm.prank(lp);
        vm.expectRevert(LeashHook.GuardrailViolated.selector);
        hook.setGuardrails(id, tooNarrow);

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

    function test_withdraw_untouchedPositionPaysZeroFeeAndRecordsTie() public {
        uint256 id = _deposit(trailing, _rails());
        _step(60);
        _step(-60);
        _step(10);

        vm.prank(lp);
        (uint256 out0, uint256 out1) = hook.withdraw(id);

        assertEq(hook.owed(author, currency0), 0, "no outperformance, exact zero fee");
        assertEq(hook.owed(author, currency1), 0);
        assertEq(_balance(currency0, lp), 1_000 ether - DEPOSIT + out0);
        assertEq(_balance(currency1, lp), 1_000 ether - DEPOSIT + out1);
        assertEq(hook.getPosition(id).owner, address(0), "position is gone");

        (,, uint24 wins, uint24 ties, uint24 losses) = hook.strategies(trailing);
        assertEq(wins, 0);
        assertEq(ties, 1, "untouched position records a tie, not a false win or loss");
        assertEq(losses, 0);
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

        uint160 valPrice = hook.valuationSqrtPriceX96(poolId);
        vm.prank(lp);
        (uint256 out0, uint256 out1) = hook.withdraw(id);

        uint256 fee0 = hook.owed(author, currency0);
        uint256 fee1 = hook.owed(author, currency1);
        assertGt(fee0 + fee1, 0, "author earned a performance fee");

        // Fee is 10% of the excess (valued at closed-block TWAP), so LP keeps bench + 90% of excess.
        uint256 excess = actual - bench;
        uint256 lpValue = RangeMath.valueIn1(valPrice, out0, out1);
        assertApproxEqRel(lpValue, bench + excess * 9 / 10, 1e12);

        (,, uint24 wins, uint24 ties, uint24 losses) = hook.strategies(trailing);
        assertEq(wins, 1);
        assertEq(ties, 0);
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

    function test_withdraw_twapValuationResistsSameBlockSpotManipulation() public {
        uint256 id = _deposit(trailing, _rails());
        _step(310);
        _poke(id);
        for (uint256 i; i < 4; ++i) {
            _step(130);
            _step(310);
        }
        skip(12);

        uint160 valPriceBefore = hook.valuationSqrtPriceX96(poolId);
        // Same-block spot manipulation attempting to skew the valuation rate before withdraw.
        _moveTo(1500);
        uint160 valPriceAfter = hook.valuationSqrtPriceX96(poolId);
        assertEq(valPriceAfter, valPriceBefore, "same-block swap cannot alter TWAP valuation price");

        vm.prank(lp);
        hook.withdraw(id);
        assertGt(hook.owed(author, currency0) + hook.owed(author, currency1), 0, "author fee preserved");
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
        (,, uint24 wins, uint24 ties, uint24 losses) = hook.strategies(trailing);
        assertEq(wins, 0);
        assertEq(ties, 0);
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
        assertEq(p.benchLiquidity, p.liquidity + 1);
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

    // ────────────── sentinel accounting & edge cases ──────────────────

    function test_wideRange_depositMigrateAndUntouchedWithdrawTie() public {
        // Wide range [-60000, 60000] at tick 0 requires ~20 wei of token1 for SENTINEL=1 (>> DUST=2).
        Guardrails memory wideRails = _rails();
        wideRails.maxWidth = 120_000;

        vm.prank(lp);
        uint256 id = hook.deposit(key, hold, wideRails, -60_000, 60_000, DEPOSIT, DEPOSIT, false);
        LeashHook.Position memory p = hook.getPosition(id);
        assertEq(p.benchLiquidity, p.liquidity + 1);

        _step(100);
        _step(-100);

        // Migrate must also succeed without sentinel underflow and keep zero fee for untouched Hold.
        vm.prank(lp);
        hook.migrate(id, trailing);
        assertEq(hook.owed(author, currency0), 0, "untouched wide range pays zero fee");
        assertEq(hook.owed(author, currency1), 0, "untouched wide range pays zero fee");
        (,, uint24 wins, uint24 ties, uint24 losses) = hook.strategies(hold);
        assertEq(wins, 0);
        assertEq(ties, 1, "untouched wide range records tie");
        assertEq(losses, 0);

        vm.prank(lp);
        (uint256 out0, uint256 out1) = hook.withdraw(id);
        assertGt(out0, 0);
        assertGt(out1, 0);
    }

    function test_decimalMismatchedPool_depositMigrateAndUntouchedWithdrawTie() public {
        // Simulates a 6-dec token0 / 18-dec token1 pool near tick +196,260 (e.g. USDC / WETH at 3000),
        // where SENTINEL=1 costs ~600+ wei of token1 and 1 atomic unit of token0 is worth ~3.3e8 token1 wei.
        int24 initTick = 196_260;
        uint160 initSqrt = TickMath.getSqrtPriceAtTick(initTick);
        (PoolKey memory usdcEthKey, PoolId usdcEthPoolId) =
            initPool(currency0, currency1, IHooks(address(hook)), 500, initSqrt);

        // Fund deep background liquidity around +196,260 (tickSpacing = 10 for 0.05% pool).
        MockERC20(Currency.unwrap(currency0)).mint(address(this), 100_000_000e6);
        MockERC20(Currency.unwrap(currency1)).mint(address(this), 100_000 ether);
        modifyLiquidityRouter.modifyLiquidity(
            usdcEthKey,
            ModifyLiquidityParams({tickLower: 190_000, tickUpper: 202_000, liquidityDelta: 1e15, salt: 0}),
            ZERO_BYTES
        );

        Guardrails memory rails = Guardrails({
            minWidth: 100,
            maxWidth: 4_000,
            maxDrift: 1_000,
            maxMovesPerDay: 4,
            minDeployedBps: 5_000,
            maxTwapDeviation: 500
        });

        // Token1 is binding here (~1800 USDC vs 0.5 ETH); deposit and migrate must not underflow on sentinel.
        vm.prank(lp);
        uint256 id = hook.deposit(usdcEthKey, hold, rails, 195_600, 196_800, 3_000e6, 0.5 ether, false);

        skip(12);
        swapRouter.swap(
            usdcEthKey,
            SwapParams({
                zeroForOne: false, amountSpecified: -10 ether, sqrtPriceLimitX96: TickMath.getSqrtPriceAtTick(196_400)
            }),
            PoolSwapTest.TestSettings({takeClaims: false, settleUsingBurn: false}),
            ZERO_BYTES
        );
        skip(12);
        swapRouter.swap(
            usdcEthKey,
            SwapParams({
                zeroForOne: true, amountSpecified: -10_000e6, sqrtPriceLimitX96: TickMath.getSqrtPriceAtTick(196_100)
            }),
            PoolSwapTest.TestSettings({takeClaims: false, settleUsingBurn: false}),
            ZERO_BYTES
        );

        (uint256 actualPerf, uint256 benchPerf) = hook.performance(id);
        uint256 tol = RangeMath.valueIn1(hook.valuationSqrtPriceX96(usdcEthPoolId), 3, 4);
        assertApproxEqAbs(actualPerf, benchPerf, tol, "view performance matches benchmark on decimal-mismatched pool");

        vm.prank(lp);
        hook.migrate(id, hold);

        vm.prank(lp);
        (uint256 out0, uint256 out1) = hook.withdraw(id);
        assertGt(out0, 0);
        assertGt(out1, 0);
        assertEq(hook.owed(author, currency0), 0, "untouched decimal-mismatched position pays zero fee");
        assertEq(hook.owed(author, currency1), 0, "untouched decimal-mismatched position pays zero fee");
        (,, uint24 wins, uint24 ties, uint24 losses) = hook.strategies(hold);
        assertEq(wins, 0, "no false win from sentinel value");
        assertEq(ties, 2, "both migrate and withdraw record clean ties");
        assertEq(losses, 0, "no false loss from token0 dust rounding");
    }

    function test_deposit_singleSidedZeroAmountAndZeroClaim() public {
        // Above spot (tick 0), range [60, 180] needs only token0; amount1Max = 0 skips token1 transfer.
        vm.prank(lp);
        uint256 id = hook.deposit(key, hold, _rails(), 60, 180, DEPOSIT, 0, false);
        vm.prank(lp);
        (uint256 out0, uint256 out1) = hook.withdraw(id);
        assertGt(out0, 0);
        assertEq(out1, 0);

        // Claiming 0 owed fees succeeds cleanly.
        vm.prank(author);
        assertEq(hook.claim(currency0), 0);
    }

    function test_demoPoolRouter_rejectsNonPositiveLiquidityAndIsolatesSalt() public {
        DemoPoolRouter demoRouter = new DemoPoolRouter(manager);
        MockERC20(Currency.unwrap(currency0)).approve(address(demoRouter), type(uint256).max);
        MockERC20(Currency.unwrap(currency1)).approve(address(demoRouter), type(uint256).max);

        demoRouter.addLiquidity(key, -600, 600, 1 ether);

        // Anyone attempting to pass negative or zero liquidityDelta is rejected.
        vm.prank(lp);
        vm.expectRevert(DemoPoolRouter.InvalidAmount.selector);
        demoRouter.addLiquidity(key, -600, 600, -1 ether);

        vm.expectRevert(DemoPoolRouter.InvalidAmount.selector);
        demoRouter.addLiquidity(key, -600, 600, 0);

        // Liquidity is keyed to caller's own salt, not shared salt 0.
        bytes32 ownerKey =
            V4Position.calculatePositionKey(address(demoRouter), -600, 600, bytes32(uint256(uint160(address(this)))));
        assertEq(manager.getPositionLiquidity(poolId, ownerKey), 1 ether);
    }
}
