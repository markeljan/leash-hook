// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {LeashFixture} from "./utils/LeashFixture.sol";
import {EvilStrategy} from "./mocks/EvilStrategy.sol";
import {GasGriefStrategy} from "./mocks/GasGriefStrategy.sol";
import {Backtester} from "../src/lens/Backtester.sol";
import {Guardrails} from "../src/types/LeashTypes.sol";
import {IStrategy} from "../src/interfaces/IStrategy.sol";
import {HoldStrategy} from "../src/strategies/HoldStrategy.sol";

contract BacktesterTest is LeashFixture {
    /// @dev Price leaves the range upward, then chops between 130 and 310.
    function _chop(uint256 rounds) internal {
        _step(310);
        for (uint256 i; i < rounds; ++i) {
            _step(130);
            _step(310);
        }
    }

    function test_run_needsHistory() public {
        vm.expectRevert(Backtester.NotEnoughHistory.selector);
        lens.run(poolId, hold, _rails(), LOWER, UPPER, 512);
    }

    function test_run_holdEqualsBenchmark() public {
        _chop(4);
        Backtester.Result memory r = lens.run(poolId, hold, _rails(), LOWER, UPPER, 512);
        assertEq(r.steps, 9);
        assertEq(r.moves, 0);
        assertEq(r.rejected, 0);
        assertEq(r.strategyValue, r.benchmarkValue);
        assertEq(r.finalLower, LOWER);
    }

    function test_run_trailingBeatsHoldOnChop() public {
        _chop(4);
        Backtester.Result memory r = lens.run(poolId, trailing, _rails(), LOWER, UPPER, 512);
        assertEq(r.moves, 1);
        assertEq(r.finalLower, 60);
        assertEq(r.finalUpper, 300);
        assertGt(r.strategyValue, r.benchmarkValue);
    }

    function test_run_guardrailsApplyInReplay() public {
        _chop(4);
        Guardrails memory rails = _rails();
        rails.maxMovesPerDay = 0;
        Backtester.Result memory r = lens.run(poolId, trailing, rails, LOWER, UPPER, 512);
        assertEq(r.moves, 0);
        assertGt(r.rejected, 0);
        assertEq(r.strategyValue, r.benchmarkValue, "a strategy that may not move is the benchmark");

        EvilStrategy evil = new EvilStrategy();
        evil.set(6000, 6240);
        r = lens.run(poolId, evil, _rails(), LOWER, UPPER, 512);
        assertEq(r.moves, 0);
        assertEq(r.rejected, r.steps);
    }

    function test_run_twapDeviationGuardrailRejectsSpikeInReplay() public {
        _step(900);
        Guardrails memory rails = _rails();
        rails.maxTwapDeviation = 300;
        Backtester.Result memory r = lens.run(poolId, trailing, rails, LOWER, UPPER, 512);
        assertEq(r.moves, 0, "single-step 900-tick jump exceeds TWAP deviation");
        assertEq(r.rejected, 1);
    }

    /// @dev The replay and the live hook agree on what the strategy does and on who wins.
    function test_run_matchesLiveOutcome() public {
        uint256 id = _deposit(trailing, _rails());
        _step(310);
        _poke(id);
        for (uint256 i; i < 4; ++i) {
            _step(130);
            _step(310);
        }

        Backtester.Result memory r = lens.run(poolId, trailing, _rails(), LOWER, UPPER, 512);
        assertEq(r.finalLower, hook.getPosition(id).tickLower);
        assertEq(r.finalUpper, hook.getPosition(id).tickUpper);

        (uint256 actual, uint256 bench) = hook.performance(id);
        assertGt(actual, bench);
        assertGt(r.strategyValue, r.benchmarkValue);
    }

    function _candidates() internal view returns (IStrategy[] memory candidates) {
        candidates = new IStrategy[](3);
        candidates[0] = trailing;
        candidates[1] = volatility;
        candidates[2] = hold;
    }

    function test_compare_matchesIndividualReplaysAndPreservesOrder() public {
        _chop(4);
        IStrategy[] memory candidates = _candidates();
        Backtester.Scorecard[] memory cards = lens.compare(poolId, candidates, _rails(), LOWER, UPPER, 512);
        assertEq(cards.length, candidates.length);

        for (uint256 i; i < cards.length; ++i) {
            Backtester.Result memory single = lens.run(poolId, candidates[i], _rails(), LOWER, UPPER, 512);
            assertEq(abi.encode(cards[i].replay), abi.encode(single));
            assertEq(address(cards[i].strategy), address(candidates[i]));
            assertEq(cards[i].author, author);
            assertEq(cards[i].perfFeeBps, PERF_FEE_BPS);
            assertEq(cards[i].liveWins + cards[i].liveTies + cards[i].liveLosses, 0);
        }
        assertEq(cards[0].replay.benchmarkValue, cards[2].replay.benchmarkValue);
        assertEq(cards[1].replay.benchmarkValue, cards[2].replay.benchmarkValue);
        assertGt(cards[0].replay.strategyValue, cards[2].replay.strategyValue);
        assertEq(cards[2].replay.strategyValue, cards[2].replay.benchmarkValue);
    }

    function test_compare_settledLiveRecordIsIndependentOfReplayWindow() public {
        uint256 trailingId = _deposit(trailing, _rails());
        uint256 holdId = _deposit(hold, _rails());
        _step(310);
        _poke(trailingId);
        for (uint256 i; i < 4; ++i) {
            _step(130);
            _step(310);
        }
        vm.startPrank(lp);
        hook.migrate(trailingId, hold);
        hook.withdraw(holdId);
        vm.stopPrank();

        // Replay only one new interval after both settlements.
        _step(130);
        _step(310);
        Backtester.Scorecard[] memory cards = lens.compare(poolId, _candidates(), _rails(), LOWER, UPPER, 2);
        assertEq(cards[0].replay.steps, 1);
        assertEq(cards[0].liveWins, 1);
        assertEq(cards[0].liveTies, 0);
        assertEq(cards[0].liveLosses, 0);
        assertEq(cards[2].liveWins, 0);
        assertEq(cards[2].liveTies, 1, "untouched hold records a tie");
        assertEq(cards[2].liveLosses, 0);
    }

    function test_compare_canScoreUnregisteredStrategy() public {
        _step(310);
        IStrategy[] memory candidates = new IStrategy[](2);
        candidates[0] = new HoldStrategy();
        candidates[1] = hold;
        Backtester.Scorecard[] memory cards = lens.compare(poolId, candidates, _rails(), LOWER, UPPER, 2);
        assertEq(cards[0].author, address(0));
        assertEq(cards[0].perfFeeBps, 0);
        assertEq(cards[0].liveWins + cards[0].liveTies + cards[0].liveLosses, 0);
        assertEq(abi.encode(cards[0].replay), abi.encode(cards[1].replay));
    }

    function test_compare_checksInputsAndHistory() public {
        IStrategy[] memory candidates = _candidates();
        vm.expectRevert(Backtester.NotEnoughHistory.selector);
        lens.compare(poolId, candidates, _rails(), LOWER, UPPER, 512);
        _step(310);

        vm.expectRevert(Backtester.BadCandidateCount.selector);
        lens.compare(poolId, new IStrategy[](0), _rails(), LOWER, UPPER, 2);
        vm.expectRevert(Backtester.BadCandidateCount.selector);
        lens.compare(poolId, new IStrategy[](9), _rails(), LOWER, UPPER, 2);

        vm.expectRevert(Backtester.InvalidStartingPosition.selector);
        lens.compare(poolId, candidates, _rails(), LOWER, UPPER + 1, 2);
        candidates[0] = IStrategy(lp);
        vm.expectRevert(abi.encodeWithSelector(Backtester.InvalidCandidate.selector, lp));
        lens.compare(poolId, candidates, _rails(), LOWER, UPPER, 2);
    }

    function test_compare_limitsWorkByActualIntervals() public {
        _chop(32); // 66 observations including initialization.
        IStrategy[] memory candidates = new IStrategy[](8);
        for (uint256 i; i < candidates.length; ++i) {
            candidates[i] = hold;
        }
        vm.expectRevert(Backtester.ComparisonTooLarge.selector);
        lens.compare(poolId, candidates, _rails(), LOWER, UPPER, 512);

        // Eight candidates times 64 intervals fits exactly.
        Backtester.Scorecard[] memory cards = lens.compare(poolId, candidates, _rails(), LOWER, UPPER, 65);
        assertEq(cards[7].replay.steps, 64);
        assertEq(cards[7].replay.strategyValue, cards[7].replay.benchmarkValue);
    }

    function test_run_validatesStartingPositionAndCandidate() public {
        _step(310);
        vm.expectRevert(Backtester.InvalidStartingPosition.selector);
        lens.run(poolId, hold, _rails(), LOWER, UPPER + 1, 2);

        vm.expectRevert(Backtester.InvalidStartingPosition.selector);
        lens.run(poolId, hold, _rails(), UPPER, LOWER, 2);

        Guardrails memory badRails = _rails();
        badRails.minWidth = 30;
        vm.expectRevert(Backtester.InvalidStartingPosition.selector);
        lens.run(poolId, hold, badRails, LOWER, UPPER, 2);

        vm.expectRevert(abi.encodeWithSelector(Backtester.InvalidCandidate.selector, lp));
        lens.run(poolId, IStrategy(lp), _rails(), LOWER, UPPER, 2);
    }

    function test_run_handlesGasGriefStrategyCleanly() public {
        _chop(2);
        GasGriefStrategy oogBomb = new GasGriefStrategy(false);
        Backtester.Result memory r = lens.run(poolId, oogBomb, _rails(), LOWER, UPPER, 512);
        assertEq(r.moves, 0);
        assertEq(r.rejected, r.steps);
        assertEq(r.strategyValue, r.benchmarkValue);
    }
}
