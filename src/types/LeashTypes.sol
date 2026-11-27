// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/// @notice Limits an LP sets on what a strategy may do with their position.
/// @dev All tick values are raw ticks, not multiples of tick spacing.
struct Guardrails {
    /// Narrowest range (tickUpper - tickLower) the strategy may choose.
    int24 minWidth;
    /// Widest range the strategy may choose.
    int24 maxWidth;
    /// Largest shift of the range centre allowed in a single move.
    int24 maxDrift;
    /// Moves allowed per UTC day.
    uint16 maxMovesPerDay;
    /// After any move, at least this share of the position's value must be in the pool,
    /// in basis points. Stops a strategy from parking the position where it cannot earn.
    uint16 minDeployedBps;
    /// Maximum allowed absolute tick deviation between the decision tick and the closed-block
    /// telemetry TWAP tick. Zero disables the TWAP deviation check.
    int24 maxTwapDeviation;
}

/// @notice Everything a strategy is allowed to see. Built only from pool telemetry
/// so that the same input can be reconstructed for any past observation.
/// @dev Live, "latest observation" means the latest one from an earlier block. A price
/// pushed around inside the current block is invisible to the strategy.
struct StrategyInput {
    /// Pool tick at the latest observation.
    int24 tick;
    int24 tickSpacing;
    /// The position's current range.
    int24 tickLower;
    int24 tickUpper;
    /// Timestamp of the latest observation.
    uint32 timestamp;
    /// The LP's guardrails, so a strategy can size its move to what will be accepted.
    Guardrails rails;
    /// Recent observation ticks, oldest first. The last element equals `tick`.
    int24[] ticks;
    /// Timestamps matching `ticks`.
    uint32[] timestamps;
}
