// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {PoolId} from "@uniswap/v4-core/src/types/PoolId.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";

import {LeashHook} from "../LeashHook.sol";
import {IStrategy} from "../interfaces/IStrategy.sol";
import {Guardrails, StrategyInput} from "../types/LeashTypes.sol";
import {Telemetry} from "../libraries/Telemetry.sol";
import {GuardrailsLib} from "../libraries/GuardrailsLib.sol";
import {RangeMath} from "../libraries/RangeMath.sol";
import {StrategyInputLib} from "../libraries/StrategyInputLib.sol";

/// @title Backtester
/// @notice Replays a pool's recorded history through any strategy, under any guardrails, and
/// reports what a position would be worth against one that never moved. View only.
///
/// The replay uses the same input builder, the same guardrail checks, the same daily rate
/// limit, and the same no-swap redeploy rule as the live hook.
///
/// @dev Approximations, applied equally to the strategy and the benchmark:
///  - Price at each step is the price at the recorded tick, not the exact sqrt price.
///  - Fees between two observations are credited in full to a range that holds the tick at
///    both ends, half to a range that holds it at one end, and not at all otherwise.
///  - The simulated position is small enough not to change the pool's fee growth.
contract Backtester {
    using GuardrailsLib for Guardrails;

    LeashHook public immutable hook;

    /// @dev Liquidity of the simulated position at the start of the window.
    uint128 internal constant START_LIQUIDITY = 1e18;
    uint256 internal constant Q64 = 1 << 64;

    struct Result {
        /// Final value of the managed position, in token1 at the last recorded price.
        uint256 strategyValue;
        /// Final value of the same starting position left untouched.
        uint256 benchmarkValue;
        /// Intervals replayed.
        uint16 steps;
        /// Moves the strategy made.
        uint16 moves;
        /// Moves the strategy asked for that the guardrails, rate limit, or funding rule refused.
        uint16 rejected;
        int24 finalLower;
        int24 finalUpper;
    }

    struct Sim {
        int24 lower;
        int24 upper;
        uint128 liquidity;
        uint256 idle0;
        uint256 idle1;
        uint32 lastMoveDay;
        uint16 movesToday;
        uint256 benchFee0;
        uint256 benchFee1;
    }

    error NotEnoughHistory();

    constructor(LeashHook _hook) {
        hook = _hook;
    }

    /// @param window How many of the most recent observations to replay (max 512).
    /// @param tickLower Starting range, which is also the benchmark range.
    function run(
        PoolId poolId,
        IStrategy strategy,
        Guardrails calldata rails,
        int24 tickLower,
        int24 tickUpper,
        uint16 window
    ) external view returns (Result memory r) {
        Telemetry.Observation[] memory obs = hook.observe(poolId, window);
        if (obs.length < 2) revert NotEnoughHistory();
        (,,, int24 spacing,) = hook.poolKeys(poolId);

        Sim memory s;
        s.lower = tickLower;
        s.upper = tickUpper;
        s.liquidity = START_LIQUIDITY;

        for (uint256 i; i + 1 < obs.length; ++i) {
            _accrue(s, obs[i], obs[i + 1], tickLower, tickUpper);
            _decide(s, r, strategy, rails, obs, i + 1, spacing);
        }

        uint160 sqrtPriceX96 = TickMath.getSqrtPriceAtTick(obs[obs.length - 1].tick);
        (uint256 a0, uint256 a1) = RangeMath.amountsFor(sqrtPriceX96, s.lower, s.upper, s.liquidity);
        r.strategyValue = RangeMath.valueIn1(sqrtPriceX96, a0 + s.idle0, a1 + s.idle1);
        (a0, a1) = RangeMath.amountsFor(sqrtPriceX96, tickLower, tickUpper, START_LIQUIDITY);
        r.benchmarkValue = RangeMath.valueIn1(sqrtPriceX96, a0 + s.benchFee0, a1 + s.benchFee1);
        r.steps = uint16(obs.length - 1);
        r.finalLower = s.lower;
        r.finalUpper = s.upper;
    }

    /// @dev Credit one interval's fees to the managed range and to the benchmark range.
    function _accrue(
        Sim memory s,
        Telemetry.Observation memory from,
        Telemetry.Observation memory to,
        int24 benchLower,
        int24 benchUpper
    ) internal pure {
        (uint256 d0, uint256 d1) = Telemetry.feeDelta(from, to);
        if (d0 == 0 && d1 == 0) return;

        uint256 w = _weight(from.tick, to.tick, s.lower, s.upper);
        if (w != 0) {
            s.idle0 += FullMath.mulDiv(d0 * w, s.liquidity, 2 * Q64);
            s.idle1 += FullMath.mulDiv(d1 * w, s.liquidity, 2 * Q64);
        }
        w = _weight(from.tick, to.tick, benchLower, benchUpper);
        if (w != 0) {
            s.benchFee0 += FullMath.mulDiv(d0 * w, START_LIQUIDITY, 2 * Q64);
            s.benchFee1 += FullMath.mulDiv(d1 * w, START_LIQUIDITY, 2 * Q64);
        }
    }

    /// @dev Ask the strategy what it would do at observation `at`, and apply it if the hook would.
    function _decide(
        Sim memory s,
        Result memory r,
        IStrategy strategy,
        Guardrails calldata rails,
        Telemetry.Observation[] memory obs,
        uint256 at,
        int24 spacing
    ) internal view {
        bool move;
        int24 lower;
        int24 upper;
        try strategy.nextRange(StrategyInputLib.build(obs, at, s.lower, s.upper, spacing, rails)) returns (
            bool m, int24 lo, int24 hi
        ) {
            (move, lower, upper) = (m, lo, hi);
        } catch {
            r.rejected += 1;
            return;
        }
        if (!move || (lower == s.lower && upper == s.upper)) return;

        if (
            rails.allows(spacing, s.lower, s.upper, lower, upper) && _rate(s, rails, obs[at].timestamp, false)
                && _move(s, rails, lower, upper, obs[at].tick)
        ) {
            _rate(s, rails, obs[at].timestamp, true);
            r.moves += 1;
        } else {
            r.rejected += 1;
        }
    }

    /// @dev Daily rate limit, as in the hook. With `commit`, records the move.
    function _rate(Sim memory s, Guardrails calldata rails, uint32 timestamp, bool commit)
        internal
        pure
        returns (bool ok)
    {
        uint32 day;
        uint16 moves;
        (ok, day, moves) = rails.rate(s.lastMoveDay, s.movesToday, timestamp);
        if (ok && commit) {
            s.lastMoveDay = day;
            s.movesToday = moves;
        }
    }

    /// @dev Same rule as the hook: pull everything, re-add what the tokens can fund, keep the
    /// rest idle. Returns false where the hook would revert for too little deployed liquidity.
    function _move(Sim memory s, Guardrails calldata rails, int24 lower, int24 upper, int24 tick)
        internal
        pure
        returns (bool)
    {
        uint160 sqrtPriceX96 = TickMath.getSqrtPriceAtTick(tick);
        (uint256 a0, uint256 a1) = RangeMath.amountsFor(sqrtPriceX96, s.lower, s.upper, s.liquidity);
        a0 += s.idle0;
        a1 += s.idle1;
        uint128 liquidity = RangeMath.liquidityFor(sqrtPriceX96, lower, upper, a0, a1);
        if (liquidity == 0) return false;

        (uint256 u0, uint256 u1) = RangeMath.amountsFor(sqrtPriceX96, lower, upper, liquidity);
        a0 -= u0;
        a1 -= u1;
        if (!rails.deployedEnough(RangeMath.valueIn1(sqrtPriceX96, u0, u1), RangeMath.valueIn1(sqrtPriceX96, a0, a1))) {
            return false;
        }

        s.lower = lower;
        s.upper = upper;
        s.liquidity = liquidity;
        s.idle0 = a0;
        s.idle1 = a1;
        return true;
    }

    /// @dev 2 if the range holds the tick at both ends of the interval, 1 if at one end, else 0.
    function _weight(int24 tickFrom, int24 tickTo, int24 lower, int24 upper) internal pure returns (uint256 w) {
        if (tickFrom >= lower && tickFrom < upper) w += 1;
        if (tickTo >= lower && tickTo < upper) w += 1;
    }
}
