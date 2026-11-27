// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {PoolId} from "@uniswap/v4-core/src/types/PoolId.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";

import {LeashHook} from "../LeashHook.sol";
import {IStrategy} from "../interfaces/IStrategy.sol";
import {Guardrails} from "../types/LeashTypes.sol";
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
    /// @dev Matches LeashHook's strategy staticcall gas cap for faithful replay parity.
    uint256 internal constant STRATEGY_GAS_LIMIT = 150_000;
    uint256 public constant MAX_CANDIDATES = 8;
    uint256 public constant MAX_COMPARISON_STEPS = 512;

    struct Result {
        /// Final value of the managed position before any author fee, in token1 at the last recorded price.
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

    struct Scorecard {
        IStrategy strategy;
        /// A zero author means the strategy has no registered fee terms or live record.
        address author;
        uint16 perfFeeBps;
        /// All pools and all time, updated when positions withdraw or migrate.
        uint24 liveWins;
        /// Positions that settled within dust tolerance of their benchmark.
        uint24 liveTies;
        /// Positions that settled below their benchmark.
        uint24 liveLosses;
        Result replay;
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
    error BadCandidateCount();
    error ComparisonTooLarge();
    error InvalidCandidate(IStrategy strategy);
    error InvalidStartingPosition();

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
        (Telemetry.Observation[] memory obs, int24 spacing) = _history(poolId, window);
        if (!rails.valid(spacing) || !rails.fits(spacing, tickLower, tickUpper)) revert InvalidStartingPosition();
        if (address(strategy).code.length == 0) revert InvalidCandidate(strategy);
        return _replay(obs, spacing, strategy, rails, tickLower, tickUpper);
    }

    /// @notice Compare deployed strategies on the same pool history and starting position, in input order.
    /// @dev Each replay is gross of author fees. Registration is optional. The live counts are from
    /// the registry and cover every position settled under the strategy, across pools and windows.
    /// Up to eight candidates may share a total of 512 strategy-intervals per call.
    function compare(
        PoolId poolId,
        IStrategy[] calldata candidates,
        Guardrails calldata rails,
        int24 tickLower,
        int24 tickUpper,
        uint16 window
    ) external view returns (Scorecard[] memory cards) {
        if (candidates.length == 0 || candidates.length > MAX_CANDIDATES) revert BadCandidateCount();
        (Telemetry.Observation[] memory obs, int24 spacing) = _history(poolId, window);
        if (candidates.length * (obs.length - 1) > MAX_COMPARISON_STEPS) revert ComparisonTooLarge();
        if (!rails.valid(spacing) || !rails.fits(spacing, tickLower, tickUpper)) revert InvalidStartingPosition();

        cards = new Scorecard[](candidates.length);
        for (uint256 i = 0; i < candidates.length; ++i) {
            IStrategy strategy = candidates[i];
            if (address(strategy).code.length == 0) revert InvalidCandidate(strategy);
            Scorecard memory card = cards[i];
            card.strategy = strategy;
            (card.author, card.perfFeeBps, card.liveWins, card.liveTies, card.liveLosses) = hook.strategies(strategy);
            card.replay = _replay(obs, spacing, strategy, rails, tickLower, tickUpper);
        }
    }

    function _history(PoolId poolId, uint16 window)
        internal
        view
        returns (Telemetry.Observation[] memory obs, int24 spacing)
    {
        obs = hook.observe(poolId, window);
        if (obs.length < 2) revert NotEnoughHistory();
        (,,, spacing,) = hook.poolKeys(poolId);
    }

    function _replay(
        Telemetry.Observation[] memory obs,
        int24 spacing,
        IStrategy strategy,
        Guardrails calldata rails,
        int24 tickLower,
        int24 tickUpper
    ) internal view returns (Result memory r) {
        Sim memory s;
        s.lower = tickLower;
        s.upper = tickUpper;
        s.liquidity = START_LIQUIDITY;

        for (uint256 i = 0; i + 1 < obs.length; ++i) {
            _accrue(s, obs[i], obs[i + 1], tickLower, tickUpper);
            _decide(s, r, strategy, rails, obs, i + 1, spacing);
        }

        uint160 sqrtPriceX96 = TickMath.getSqrtPriceAtTick(obs[obs.length - 1].tick);
        (uint256 a0, uint256 a1) = RangeMath.amountsFor(sqrtPriceX96, s.lower, s.upper, s.liquidity);
        r.strategyValue = RangeMath.valueIn1(sqrtPriceX96, a0 + s.idle0, a1 + s.idle1);
        (a0, a1) = RangeMath.amountsFor(sqrtPriceX96, tickLower, tickUpper, START_LIQUIDITY);
        r.benchmarkValue = RangeMath.valueIn1(sqrtPriceX96, a0 + s.benchFee0, a1 + s.benchFee1);
        // casting to 'uint16' is safe because obs.length <= Telemetry.CARDINALITY (512)
        // forge-lint: disable-next-line(unsafe-typecast)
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
        bool move = false;
        int24 lower = 0;
        int24 upper = 0;
        try strategy.nextRange{gas: STRATEGY_GAS_LIMIT}(
            StrategyInputLib.build(obs, at, s.lower, s.upper, spacing, rails)
        ) returns (
            bool m, int24 lo, int24 hi
        ) {
            (move, lower, upper) = (m, lo, hi);
        } catch {
            r.rejected += 1;
            return;
        }
        if (!move || (lower == s.lower && upper == s.upper)) return;

        (int24 twap, bool hasTwap) = Telemetry.twapTick(obs, at, StrategyInputLib.LOOKBACK, obs[at].timestamp);
        if (
            (!hasTwap || rails.withinTwap(obs[at].tick, twap)) && rails.allows(spacing, s.lower, s.upper, lower, upper)
                && _rate(s, rails, obs[at].timestamp, false) && _move(s, rails, lower, upper, obs[at].tick)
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
