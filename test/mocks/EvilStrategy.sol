// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IStrategy} from "../../src/interfaces/IStrategy.sol";
import {StrategyInput} from "../../src/types/LeashTypes.sol";

/// @notice Proposes whatever range it is told to, ignoring the LP's guardrails.
contract EvilStrategy is IStrategy {
    int24 public lower;
    int24 public upper;

    function set(int24 _lower, int24 _upper) external {
        (lower, upper) = (_lower, _upper);
    }

    function nextRange(StrategyInput calldata) external view returns (bool, int24, int24) {
        return (true, lower, upper);
    }
}
