// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IStrategy} from "../../src/interfaces/IStrategy.sol";
import {StrategyInput} from "../../src/types/LeashTypes.sol";

/// @notice Always reverts when consulted, used to test isolation in `_afterSwap` and `Backtester`.
contract RevertingStrategy is IStrategy {
    error Boom();

    function nextRange(StrategyInput calldata) external pure returns (bool, int24, int24) {
        revert Boom();
    }
}
