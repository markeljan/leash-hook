// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {StrategyInput} from "../types/LeashTypes.sol";

/// @title IStrategy
/// @notice A strategy answers one question: given what the pool has done, where should this range sit?
/// @dev Strategies never hold funds and cannot swap. They are called with staticcall.
/// A strategy that reads anything other than `input` will still work live, but its
/// on-chain backtest stops being a faithful replay.
interface IStrategy {
    /// @return move False to leave the position where it is.
    /// @return tickLower Proposed lower tick. Must be a multiple of tick spacing.
    /// @return tickUpper Proposed upper tick. Must be a multiple of tick spacing.
    function nextRange(StrategyInput calldata input) external view returns (bool move, int24 tickLower, int24 tickUpper);
}
