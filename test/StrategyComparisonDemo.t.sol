// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {LeashFixture} from "./utils/LeashFixture.sol";
import {IStrategy} from "../src/interfaces/IStrategy.sol";
import {Backtester} from "../src/lens/Backtester.sol";

/// @notice Run with `forge test --match-contract StrategyComparisonDemo -vv`.
contract StrategyComparisonDemo is LeashFixture {
    function test_demo_choppyMarket() public {
        uint256 id = _deposit(trailing, _rails());
        _step(310);
        _poke(id);
        for (uint256 i; i < 4; ++i) {
            _step(130);
            _step(310);
        }

        emit log("Ticks: 0 -> 310, then four round trips to 130 and back to 310");
        Backtester.Scorecard memory card = _settleAndCompare(id);
        assertGt(card.replay.strategyValue, card.replay.benchmarkValue);
        assertEq(card.liveWins, 1);
        assertTrue(hook.owed(author, currency0) > 0 || hook.owed(author, currency1) > 0);
    }

    function test_demo_priceReversal() public {
        uint256 id = _deposit(trailing, _rails());
        _step(310);
        _poke(id);
        _step(-310);

        emit log("Ticks: 0 -> 310 -> -310");
        Backtester.Scorecard memory card = _settleAndCompare(id);
        assertLt(card.replay.strategyValue, card.replay.benchmarkValue);
        assertEq(card.liveLosses, 1);
        assertEq(hook.owed(author, currency0), 0);
        assertEq(hook.owed(author, currency1), 0);
    }

    function _settleAndCompare(uint256 id) internal returns (Backtester.Scorecard memory trailingCard) {
        (uint256 positionValue, uint256 benchmarkValue) = hook.performance(id);
        emit log("Local position values in token1, before withdrawal");
        emit log_named_decimal_uint("  Passive starting range", benchmarkValue, 18);
        emit log_named_decimal_uint("  Trailing Range", positionValue, 18);

        vm.prank(lp);
        hook.withdraw(id);
        emit log_named_decimal_uint("Author fee accrued in token0", hook.owed(author, currency0), 18);
        emit log_named_decimal_uint("Author fee accrued in token1", hook.owed(author, currency1), 18);

        IStrategy[] memory candidates = new IStrategy[](2);
        candidates[0] = hold;
        candidates[1] = trailing;
        Backtester.Scorecard[] memory cards = lens.compare(poolId, candidates, _rails(), LOWER, UPPER, 512);
        Backtester.Result memory held = cards[0].replay;
        trailingCard = cards[1];
        Backtester.Result memory moved = trailingCard.replay;

        assertEq(held.strategyValue, held.benchmarkValue);
        assertEq(held.benchmarkValue, moved.benchmarkValue);
        assertEq(held.moves, 0);

        emit log_named_uint("Swap intervals replayed", held.steps);
        emit log("Replay values in token1, before author fees");
        emit log_named_decimal_uint("  Passive starting range", held.benchmarkValue, 18);
        emit log_named_decimal_uint("  Hold", held.strategyValue, 18);
        emit log_named_decimal_uint("  Trailing Range", moved.strategyValue, 18);
        emit log_named_uint("Trailing Range moves in replay", moved.moves);
        emit log_named_uint("Settled local Trailing Range wins", trailingCard.liveWins);
        emit log_named_uint("Settled local Trailing Range ties or losses", trailingCard.liveLosses);
    }
}
