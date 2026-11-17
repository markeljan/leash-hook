// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IStrategy} from "../interfaces/IStrategy.sol";
import {StrategyInput} from "../types/LeashTypes.sol";

/// @title HoldStrategy
/// @notice Never moves. The control group for backtests.
contract HoldStrategy is IStrategy {
    function nextRange(StrategyInput calldata input) external pure returns (bool, int24, int24) {
        return (false, input.tickLower, input.tickUpper);
    }
}
