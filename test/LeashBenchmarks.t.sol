// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {V4Quoter} from "v4-periphery/src/lens/V4Quoter.sol";
import {IV4Quoter} from "v4-periphery/src/interfaces/IV4Quoter.sol";

import {LeashFixture} from "./utils/LeashFixture.sol";
import {LeashHook} from "../src/LeashHook.sol";
import {Backtester} from "../src/lens/Backtester.sol";
import {IStrategy} from "../src/interfaces/IStrategy.sol";

/// @notice Reproducible gas benchmarks for LeashHook keeperless `afterSwap`, `Backtester.compare`,
/// and `V4Quoter.quoteExactInputSingle`.
/// Run with `forge test --match-contract LeashBenchmarksTest -vv`.
contract LeashBenchmarksTest is LeashFixture {
    V4Quoter internal quoter;

    function setUp() public override {
        super.setUp();
        quoter = new V4Quoter(manager);
    }

    function test_benchmark_swapGas_idlePool() public {
        // Warm pool telemetry & swap path, then measure a bare swap with 0 auto-rebalance positions.
        _step(310);
        skip(12);

        uint256 g0 = gasleft();
        _moveTo(320);
        uint256 gasUsed = g0 - gasleft();

        assertEq(hook.autoQueueLength(poolId), 0);
        assertEq(_tick(), 320);
        emit log_named_uint("Swap gas (idle pool, 0 queued)", gasUsed);
    }

    function test_benchmark_swapGas_oneAutoRebalance() public {
        uint256 id1 = _depositAuto(trailing, _rails());
        _step(310);
        skip(12);

        uint256 g0 = gasleft();
        _moveTo(320);
        uint256 gasUsed = g0 - gasleft();

        LeashHook.Position memory p1 = hook.getPosition(id1);
        assertEq(p1.tickLower, 60, "position 1 auto-rebalanced");
        assertEq(p1.tickUpper, 300);
        emit log_named_uint("Swap gas (1 keeperless auto-rebalance)", gasUsed);
    }

    function test_benchmark_swapGas_twoAutoRebalancesCap() public {
        uint256 id1 = _depositAuto(trailing, _rails());
        uint256 id2 = _depositAuto(volatility, _rails());
        _step(310);
        skip(12);

        uint256 g0 = gasleft();
        _moveTo(320);
        uint256 gasUsed = g0 - gasleft();

        LeashHook.Position memory p1 = hook.getPosition(id1);
        LeashHook.Position memory p2 = hook.getPosition(id2);
        assertEq(p1.tickLower, 60, "trailing auto-rebalanced");
        assertTrue(p2.tickLower != LOWER || p2.tickUpper != UPPER, "volatility auto-rebalanced");
        emit log_named_uint("Swap gas (2 keeperless auto-rebalances, cap)", gasUsed);
    }

    function test_benchmark_backtesterCompare_64And170Intervals() public {
        // Seed 170 choppy blocks so 3 candidates x 170 intervals = 510 <= MAX_COMPARISON_STEPS (512).
        for (uint256 i = 0; i < 170; ++i) {
            _step(i % 2 == 0 ? int24(310) : int24(130));
        }

        IStrategy[] memory candidates = new IStrategy[](3);
        candidates[0] = hold;
        candidates[1] = trailing;
        candidates[2] = volatility;

        uint256 g64Start = gasleft();
        Backtester.Scorecard[] memory cards64 = lens.compare(poolId, candidates, _rails(), LOWER, UPPER, 65);
        uint256 gas64 = g64Start - gasleft();

        uint256 g170Start = gasleft();
        Backtester.Scorecard[] memory cards170 = lens.compare(poolId, candidates, _rails(), LOWER, UPPER, 171);
        uint256 gas170 = g170Start - gasleft();

        assertEq(cards64[0].replay.steps, 64);
        assertEq(cards170[0].replay.steps, 170);
        assertEq(cards64[0].replay.strategyValue, cards64[0].replay.benchmarkValue);
        assertEq(cards170[0].replay.strategyValue, cards170[0].replay.benchmarkValue);
        assertGt(cards170[1].replay.strategyValue, cards170[0].replay.benchmarkValue);

        emit log_named_uint("Backtester.compare gas (3 strategies x 64 intervals)", gas64);
        emit log_named_uint("Backtester.compare gas (3 strategies x 170 intervals)", gas170);
    }

    function test_benchmark_quoterGas_idleAndWithDueRebalances() public {
        // Idle pool quote (0 queued auto-rebalance positions).
        uint256 gIdleStart = gasleft();
        (uint256 idleOut, uint256 idleEstimate) = quoter.quoteExactInputSingle(
            IV4Quoter.QuoteExactSingleParams({
                poolKey: key, zeroForOne: true, exactAmount: 5 ether, hookData: ZERO_BYTES
            })
        );
        uint256 idleCallGas = gIdleStart - gasleft();
        assertGt(idleOut, 0);
        assertGt(idleEstimate, 0);

        // Queue 2 opted-in auto-rebalance positions and push price out of range so both are due.
        _depositAuto(trailing, _rails());
        _depositAuto(volatility, _rails());
        _step(310);
        skip(12);

        uint256 gDueStart = gasleft();
        (uint256 dueOut, uint256 dueEstimate) = quoter.quoteExactInputSingle(
            IV4Quoter.QuoteExactSingleParams({
                poolKey: key, zeroForOne: true, exactAmount: 5 ether, hookData: ZERO_BYTES
            })
        );
        uint256 dueCallGas = gDueStart - gasleft();
        assertGt(dueOut, 0);
        assertGt(dueEstimate, 0);

        emit log_named_uint("V4Quoter.quoteExactInputSingle gasEstimate (idle)", idleEstimate);
        emit log_named_uint("V4Quoter.quoteExactInputSingle total call gas (idle)", idleCallGas);
        emit log_named_uint("V4Quoter.quoteExactInputSingle gasEstimate (2 due rebalances)", dueEstimate);
        emit log_named_uint("V4Quoter.quoteExactInputSingle total call gas (2 due rebalances)", dueCallGas);
    }
}
