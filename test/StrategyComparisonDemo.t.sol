// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {LeashFixture} from "./utils/LeashFixture.sol";
import {IStrategy} from "../src/interfaces/IStrategy.sol";
import {Backtester} from "../src/lens/Backtester.sol";

/// @notice Run with `forge test --match-contract StrategyComparisonDemo -vv`.
contract StrategyComparisonDemo is LeashFixture {
    function test_demo_choppyMarket() public {
        uint256 trailingId = _deposit(trailing, _rails());
        uint256 volId = _deposit(volatility, _rails());
        _step(310);
        _poke(trailingId);
        skip(12);
        hook.poke(volId);
        for (uint256 i; i < 4; ++i) {
            _step(130);
            _step(310);
        }

        emit log("Ticks: 0 -> 310, then four round trips to 130 and back to 310");
        Backtester.Scorecard[] memory cards = _settleAndCompare(trailingId, volId);
        assertGt(cards[1].replay.strategyValue, cards[1].replay.benchmarkValue);
        assertEq(cards[1].liveWins, 1);
        assertTrue(hook.owed(author, currency0) > 0 || hook.owed(author, currency1) > 0);
    }

    function test_demo_priceReversal() public {
        uint256 trailingId = _deposit(trailing, _rails());
        uint256 volId = _deposit(volatility, _rails());
        _step(310);
        _poke(trailingId);
        skip(12);
        hook.poke(volId);
        _step(-310);

        emit log("Ticks: 0 -> 310 -> -310");
        // Withdraw Trailing first to verify zero fee when fixed-width trailing underperforms.
        (uint256 trailingVal, uint256 benchVal) = hook.performance(trailingId);
        (uint256 volVal,) = hook.performance(volId);
        emit log("Local position values in token1 (TWAP valued), before withdrawal");
        emit log_named_decimal_uint("  Passive starting range", benchVal, 18);
        emit log_named_decimal_uint("  Trailing Range", trailingVal, 18);
        emit log_named_decimal_uint("  Volatility Width", volVal, 18);

        vm.prank(lp);
        hook.withdraw(trailingId);
        assertEq(hook.owed(author, currency0), 0, "trailing earns zero fee on underperformance");
        assertEq(hook.owed(author, currency1), 0, "trailing earns zero fee on underperformance");

        vm.prank(lp);
        hook.withdraw(volId);
        emit log_named_decimal_uint("Volatility Width author fee token0", hook.owed(author, currency0), 18);
        emit log_named_decimal_uint("Volatility Width author fee token1", hook.owed(author, currency1), 18);

        Backtester.Scorecard[] memory cards = _compareAll();
        assertLt(cards[1].replay.strategyValue, cards[1].replay.benchmarkValue);
        assertEq(cards[1].liveLosses, 1);
    }

    function test_demo_keeperlessAutoRebalance() public {
        uint256 id = _depositAuto(trailing, _rails());
        // Swap 1 moves price out of range; swap 2 (next block) triggers keeperless rebalance inside afterSwap.
        _step(310);
        assertEq(hook.getPosition(id).tickLower, LOWER, "same-block anti-sandwich protection");
        _step(320);
        assertEq(hook.getPosition(id).tickLower, 60, "rebalanced inside afterSwap with zero keeper");
        for (uint256 i; i < 3; ++i) {
            _step(130);
            _step(310);
        }
        (uint256 actual, uint256 bench) = hook.performance(id);
        emit log("Keeperless afterSwap auto-rebalance (zero poke() calls)");
        emit log_named_decimal_uint("  Passive starting range (TWAP valued)", bench, 18);
        emit log_named_decimal_uint("  Auto-rebalanced Trailing Range", actual, 18);
        assertGt(actual, bench);
    }

    function _settleAndCompare(uint256 trailingId, uint256 volId)
        internal
        returns (Backtester.Scorecard[] memory cards)
    {
        (uint256 trailingVal, uint256 benchVal) = hook.performance(trailingId);
        (uint256 volVal,) = hook.performance(volId);
        emit log("Local position values in token1 (TWAP valued), before withdrawal");
        emit log_named_decimal_uint("  Passive starting range", benchVal, 18);
        emit log_named_decimal_uint("  Trailing Range", trailingVal, 18);
        emit log_named_decimal_uint("  Volatility Width", volVal, 18);

        vm.startPrank(lp);
        hook.withdraw(trailingId);
        hook.withdraw(volId);
        vm.stopPrank();
        emit log_named_decimal_uint("Author fee accrued in token0", hook.owed(author, currency0), 18);
        emit log_named_decimal_uint("Author fee accrued in token1", hook.owed(author, currency1), 18);

        cards = _compareAll();
    }

    function _compareAll() internal returns (Backtester.Scorecard[] memory cards) {
        IStrategy[] memory candidates = new IStrategy[](3);
        candidates[0] = hold;
        candidates[1] = trailing;
        candidates[2] = volatility;
        cards = lens.compare(poolId, candidates, _rails(), LOWER, UPPER, 512);

        assertEq(cards[0].replay.strategyValue, cards[0].replay.benchmarkValue);
        assertEq(cards[0].replay.benchmarkValue, cards[1].replay.benchmarkValue);
        assertEq(cards[0].replay.benchmarkValue, cards[2].replay.benchmarkValue);

        emit log_named_uint("Swap intervals replayed", cards[0].replay.steps);
        emit log("Replay values in token1, before author fees");
        emit log_named_decimal_uint("  Passive starting range", cards[0].replay.benchmarkValue, 18);
        emit log_named_decimal_uint("  Hold", cards[0].replay.strategyValue, 18);
        emit log_named_decimal_uint("  Trailing Range", cards[1].replay.strategyValue, 18);
        emit log_named_decimal_uint("  Volatility Width", cards[2].replay.strategyValue, 18);
        emit log_named_uint("Trailing Range live wins", cards[1].liveWins);
        emit log_named_uint("Trailing Range live losses", cards[1].liveLosses);
        emit log_named_uint("Volatility Width live wins", cards[2].liveWins);
        emit log_named_uint("Volatility Width live losses", cards[2].liveLosses);
    }
}
