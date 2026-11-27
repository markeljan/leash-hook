// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {LeashFixture} from "./utils/LeashFixture.sol";
import {Backtester} from "../src/lens/Backtester.sol";
import {LeashHook} from "../src/LeashHook.sol";
import {Guardrails, StrategyInput} from "../src/types/LeashTypes.sol";
import {GuardrailsLib} from "../src/libraries/GuardrailsLib.sol";

contract VolatilityWidthStrategyTest is LeashFixture {
    function test_widensInVolatileRegime() public {
        Guardrails memory rails = _rails();
        rails.minWidth = 120;
        rails.maxWidth = 600;
        rails.maxTwapDeviation = 600;
        uint256 id = _deposit(volatility, rails);

        // High-volatility swings (>200 ticks per step) pushing out of [-120, 120].
        _step(260);
        _step(-20);
        _step(340);
        _poke(id);

        LeashHook.Position memory p = hook.getPosition(id);
        int24 width = p.tickUpper - p.tickLower;
        assertGt(width, UPPER - LOWER, "high realized volatility widens the range beyond starting 240 ticks");
        assertLe(width, rails.maxWidth);
        assertLe(p.tickUpper, 300, "all-token1 range anchored at or below price");
    }

    function test_tightensInCalmRegime() public {
        Guardrails memory rails = _rails();
        rails.minWidth = 120;
        rails.maxWidth = 600;
        // Start with a wide 480-tick range.
        vm.prank(lp);
        uint256 id = hook.deposit(key, volatility, rails, -240, 240, DEPOSIT, DEPOSIT, false);

        // Very calm oscillation (small 10-tick moves inside range).
        _step(10);
        _step(0);
        _step(10);
        _step(0);
        _poke(id);

        LeashHook.Position memory p = hook.getPosition(id);
        int24 width = p.tickUpper - p.tickLower;
        assertLt(width, 480, "calm realized volatility tightens range for higher fee concentration");
        assertGe(width, rails.minWidth);
    }

    function test_liveAndBacktesterAgree() public {
        Guardrails memory rails = _rails();
        rails.minWidth = 120;
        rails.maxWidth = 600;
        rails.maxMovesPerDay = 4;
        uint256 id = _deposit(volatility, rails);

        _step(310);
        _poke(id);
        for (uint256 i; i < 4; ++i) {
            _step(130);
            _step(310);
        }

        Backtester.Result memory r = lens.run(poolId, volatility, rails, LOWER, UPPER, 512);
        LeashHook.Position memory p = hook.getPosition(id);
        assertGt(r.moves, 0);
        assertGt(p.tickUpper - p.tickLower, 0);

        (uint256 actual, uint256 bench) = hook.performance(id);
        assertGt(actual, bench, "live volatility strategy beat benchmark on chop");
        assertGt(r.strategyValue, r.benchmarkValue, "backtest agrees volatility strategy beat benchmark");
    }

    function test_boundaryNearMinTick_neverViolatesMaxDrift() public view {
        int24 spacing = 60;
        int24 minTick = TickMath.minUsableTick(spacing); // -887220
        Guardrails memory rails = Guardrails({
            minWidth: 120, maxWidth: 1_200, maxDrift: 60, maxMovesPerDay: 4, minDeployedBps: 5_000, maxTwapDeviation: 0
        });
        int24[] memory ticks = new int24[](2);
        ticks[0] = minTick + 1_200;
        ticks[1] = minTick + 320;
        uint32[] memory ts = new uint32[](2);
        ts[0] = 1_800_000_000;
        ts[1] = 1_800_000_012;

        StrategyInput memory input = StrategyInput({
            tick: minTick + 320,
            tickSpacing: spacing,
            tickLower: minTick + 300,
            tickUpper: minTick + 420,
            timestamp: ts[1],
            rails: rails,
            ticks: ticks,
            timestamps: ts
        });

        (bool move, int24 newLower, int24 newUpper) = volatility.nextRange(input);
        if (move) {
            assertTrue(GuardrailsLib.allows(rails, spacing, input.tickLower, input.tickUpper, newLower, newUpper));
        }
    }

    function test_maxDriftZeroWithOddWidthDelta_neverViolatesMaxDrift() public view {
        int24 spacing = 60;
        Guardrails memory rails = Guardrails({
            minWidth: 60, maxWidth: 600, maxDrift: 0, maxMovesPerDay: 4, minDeployedBps: 5_000, maxTwapDeviation: 0
        });
        int24[] memory ticks = new int24[](2);
        ticks[0] = 60;
        ticks[1] = 0; // avgAbs = 60 -> raw = 60 + 120 = 180 (odd multiple of 60 vs current width 240)
        uint32[] memory ts = new uint32[](2);
        ts[0] = 1_800_000_000;
        ts[1] = 1_800_000_012;

        StrategyInput memory input = StrategyInput({
            tick: 0,
            tickSpacing: spacing,
            tickLower: -120,
            tickUpper: 120,
            timestamp: ts[1],
            rails: rails,
            ticks: ticks,
            timestamps: ts
        });

        (bool move, int24 newLower, int24 newUpper) = volatility.nextRange(input);
        if (move) {
            assertTrue(GuardrailsLib.allows(rails, spacing, -120, 120, newLower, newUpper));
        }
    }

    function test_hugeMaxWidth_neverOverflowsInt24OrExceedsUsable() public view {
        int24 spacing = 60;
        Guardrails memory rails = Guardrails({
            minWidth: 120,
            maxWidth: type(int24).max,
            maxDrift: 2_000_000,
            maxMovesPerDay: 4,
            minDeployedBps: 5_000,
            maxTwapDeviation: 0
        });
        int24[] memory ticks = new int24[](2);
        ticks[0] = -800_000;
        ticks[1] = 800_000;
        uint32[] memory ts = new uint32[](2);
        ts[0] = 1_800_000_000;
        ts[1] = 1_800_000_012;

        StrategyInput memory input = StrategyInput({
            tick: 800_000,
            tickSpacing: spacing,
            tickLower: -120,
            tickUpper: 120,
            timestamp: ts[1],
            rails: rails,
            ticks: ticks,
            timestamps: ts
        });

        (bool move, int24 newLower, int24 newUpper) = volatility.nextRange(input);
        assertTrue(move);
        assertTrue(GuardrailsLib.allows(rails, spacing, -120, 120, newLower, newUpper));
    }

    function test_breakoutWithTightMaxDrift_staysOnFundableSide() public view {
        int24 spacing = 60;
        Guardrails memory rails = Guardrails({
            minWidth: 120, maxWidth: 600, maxDrift: 60, maxMovesPerDay: 4, minDeployedBps: 5_000, maxTwapDeviation: 0
        });
        int24[] memory ticks = new int24[](2);
        ticks[0] = -200;
        ticks[1] = 190; // big swing -> targetWidth=600, exited above upper=120
        uint32[] memory ts = new uint32[](2);
        ts[0] = 1_800_000_000;
        ts[1] = 1_800_000_012;

        StrategyInput memory input = StrategyInput({
            tick: 190,
            tickSpacing: spacing,
            tickLower: -120,
            tickUpper: 120,
            timestamp: ts[1],
            rails: rails,
            ticks: ticks,
            timestamps: ts
        });

        (bool move, int24 newLower, int24 newUpper) = volatility.nextRange(input);
        assertTrue(move);
        assertTrue(GuardrailsLib.allows(rails, spacing, -120, 120, newLower, newUpper));
        assertLe(newUpper, 180, "upward breakout range must stay at or below price so token1 funds it");
    }

    function testFuzz_nextRange_alwaysSatisfiesAllowsAndSpacing(
        int24 currentTick,
        int24 oldLower,
        uint8 oldWidthSteps,
        int24 prevTick,
        int24 maxDrift,
        int24 maxWidth
    ) public view {
        int24 spacing = 60;
        int24 minTick = TickMath.minUsableTick(spacing);
        int24 maxTick = TickMath.maxUsableTick(spacing);
        int24 width = int24(uint24(bound(oldWidthSteps, 2, 10))) * spacing;
        oldLower = int24(bound(oldLower, minTick / spacing, (maxTick - width) / spacing)) * spacing;
        int24 oldUpper = oldLower + width;
        currentTick = int24(bound(currentTick, TickMath.MIN_TICK, TickMath.MAX_TICK));
        prevTick = int24(bound(prevTick, TickMath.MIN_TICK, TickMath.MAX_TICK));
        maxDrift = int24(bound(maxDrift, 0, 20_000));
        maxWidth = int24(bound(maxWidth, width, type(int24).max));

        Guardrails memory rails = Guardrails({
            minWidth: 120,
            maxWidth: maxWidth,
            maxDrift: maxDrift,
            maxMovesPerDay: 4,
            minDeployedBps: 5_000,
            maxTwapDeviation: 400
        });

        int24[] memory ticks = new int24[](2);
        ticks[0] = prevTick;
        ticks[1] = currentTick;
        uint32[] memory timestamps = new uint32[](2);
        timestamps[0] = 1_800_000_000;
        timestamps[1] = 1_800_000_012;

        StrategyInput memory input = StrategyInput({
            tick: currentTick,
            tickSpacing: spacing,
            tickLower: oldLower,
            tickUpper: oldUpper,
            timestamp: timestamps[1],
            rails: rails,
            ticks: ticks,
            timestamps: timestamps
        });

        (bool move, int24 newLower, int24 newUpper) = volatility.nextRange(input);
        if (move) {
            assertTrue(
                GuardrailsLib.allows(rails, spacing, oldLower, oldUpper, newLower, newUpper),
                "proposed range must obey all guardrails and spacing"
            );
            assertTrue(newLower != oldLower || newUpper != oldUpper, "move must change range");
        }

        (bool tMove, int24 tLower, int24 tUpper) = trailing.nextRange(input);
        if (tMove) {
            assertTrue(
                GuardrailsLib.allows(rails, spacing, oldLower, oldUpper, tLower, tUpper),
                "trailing range must obey all guardrails and spacing"
            );
            assertTrue(tLower != oldLower || tUpper != oldUpper, "trailing move must change range");
        }
    }
}
