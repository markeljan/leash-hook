// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IStrategy} from "../../src/interfaces/IStrategy.sol";
import {StrategyInput} from "../../src/types/LeashTypes.sol";

/// @notice Adversarial strategy that burns all forwarded gas or reverts with a large return bomb.
/// Used to verify bounded gas stipends in `LeashHook._afterSwap`, `LeashHook._propose`, and `Backtester`.
contract GasGriefStrategy is IStrategy {
    bool public returnBomb;

    constructor(bool _returnBomb) {
        returnBomb = _returnBomb;
    }

    function nextRange(StrategyInput calldata) external view returns (bool, int24, int24) {
        if (returnBomb) {
            assembly {
                revert(0, 32768)
            }
        }
        assembly {
            invalid()
        }
    }
}
