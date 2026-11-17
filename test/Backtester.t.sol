// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {LeashFixture} from "./utils/LeashFixture.sol";
import {EvilStrategy} from "./mocks/EvilStrategy.sol";
import {Backtester} from "../src/lens/Backtester.sol";
import {Guardrails} from "../src/types/LeashTypes.sol";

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
}
