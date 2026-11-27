// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {BaseHook} from "v4-periphery/src/utils/BaseHook.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {Currency, CurrencyLibrary} from "@uniswap/v4-core/src/types/Currency.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {ModifyLiquidityParams, SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {FullMath} from "@uniswap/v4-core/src/libraries/FullMath.sol";
import {FixedPoint128} from "@uniswap/v4-core/src/libraries/FixedPoint128.sol";
import {Position as V4Position} from "@uniswap/v4-core/src/libraries/Position.sol";
import {SafeTransferLib} from "solmate/src/utils/SafeTransferLib.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";

import {IStrategy} from "./interfaces/IStrategy.sol";
import {Guardrails, StrategyInput} from "./types/LeashTypes.sol";
import {Telemetry} from "./libraries/Telemetry.sol";
import {GuardrailsLib} from "./libraries/GuardrailsLib.sol";
import {RangeMath} from "./libraries/RangeMath.sol";
import {StrategyInputLib} from "./libraries/StrategyInputLib.sol";

/// @title LeashHook
/// @notice LPs deposit a range position and lease the right to move it to a strategy contract.
/// The strategy can only choose where the range sits, inside guardrails the LP sets.
/// It can never swap, withdraw, or widen its own permissions.
///
/// The hook also:
///  - records a ring buffer of pool observations that strategies read and that can be replayed,
///  - tracks a "did nothing" benchmark for every position, exactly, using a 1-unit sentinel
///    position left at the original range so the pool keeps that range's fee growth alive,
///  - pays the strategy author a performance fee only on value above that benchmark.
///
/// @dev Positions are held by the hook in the PoolManager, one per LP, separated by salt.
/// Rebalances never swap: liquidity is removed and as much as possible is re-added at the
/// new range, with any remainder kept idle for the LP.
contract LeashHook is BaseHook, IUnlockCallback {
    using PoolIdLibrary for PoolKey;
    using StateLibrary for IPoolManager;
    using CurrencyLibrary for Currency;
    using Telemetry for Telemetry.Buffer;
    using GuardrailsLib for Guardrails;

    // ───────────────────────────── types ─────────────────────────────

    enum Action {
        Deposit,
        Rebalance,
        Withdraw,
        Migrate
    }

    struct StrategyInfo {
        /// Receives performance fees.
        address author;
        /// Share of value above benchmark, in basis points. Fixed at registration.
        uint16 perfFeeBps;
        /// Positions that closed or migrated above / within dust tolerance of / below benchmark.
        uint24 wins;
        uint24 ties;
        uint24 losses;
    }

    struct Position {
        address owner;
        int24 tickLower;
        int24 tickUpper;
        uint32 lastMoveDay;
        uint16 movesToday;
        IStrategy strategy;
        uint128 liquidity;
        /// Benchmark: the range and total starting liquidity (active + sentinel) when the strategy took over.
        uint128 benchLiquidity;
        int24 benchLower;
        int24 benchUpper;
        PoolId poolId;
        Guardrails rails;
        /// Tokens held by the hook for this position that are not in the pool.
        uint256 idle0;
        uint256 idle1;
        uint256 benchIdle0;
        uint256 benchIdle1;
        uint256 benchFeeGrowthInside0X128;
        uint256 benchFeeGrowthInside1X128;
    }

    /// @dev Running totals while the PoolManager is unlocked.
    struct Session {
        /// Tokens available to the position outside the pool.
        uint256 avail0;
        uint256 avail1;
        /// Net of all pool deltas, settled once at the end.
        int256 net0;
        int256 net1;
    }

    // ──────────────────────────── constants ───────────────────────────

    uint16 public constant MAX_PERF_FEE_BPS = 2_000;
    uint16 public constant LOOKBACK = StrategyInputLib.LOOKBACK;
    uint16 public constant CARDINALITY = Telemetry.CARDINALITY;
    /// @dev Liquidity of the benchmark sentinel position.
    uint128 internal constant SENTINEL = 1;
    /// @dev Wei of each token held back from every placement: covers PoolManager round-up for position + sentinel.
    uint256 internal constant DUST = 2;
    /// @dev Base value delta (in token1 wei) combined with 3 wei of token0 at valuation price for ties.
    uint256 internal constant TIE_TOLERANCE = 4;
    /// @notice Maximum opt-in positions rebalanced automatically inside a single `afterSwap`.
    uint256 public constant MAX_AUTO_REBALANCES_PER_SWAP = 2;
    /// @dev Maximum queued positions inspected per swap to cap swap gas overhead.
    uint256 internal constant MAX_AUTO_CHECKS_PER_SWAP = 4;
    /// @dev Max gas forwarded to a strategy's `nextRange` staticcall.
    uint256 internal constant STRATEGY_GAS_LIMIT = 150_000;
    /// @dev Max gas forwarded to a single `_tryAutoRebalance` self-call inside `_afterSwap`.
    uint256 internal constant AUTO_REBALANCE_GAS_LIMIT = 500_000;

    // ───────────────────────────── storage ────────────────────────────

    mapping(PoolId => PoolKey) public poolKeys;
    mapping(PoolId => Telemetry.Buffer) internal _telemetry;
    mapping(uint256 => Position) internal _positions;
    mapping(IStrategy => StrategyInfo) public strategies;
    /// @notice Performance fees claimable by a strategy author, per currency.
    mapping(address => mapping(Currency => uint256)) public owed;
    mapping(PoolId => uint256[]) internal _autoQueue;
    mapping(PoolId => uint256) internal _autoCursor;
    mapping(uint256 => uint256) internal _autoIndexPlusOne;
    uint256 public nextId = 1;

    // ───────────────────────────── events ─────────────────────────────

    event StrategyRegistered(IStrategy indexed strategy, address indexed author, uint16 perfFeeBps);
    event Deposited(
        uint256 indexed id,
        address indexed owner,
        PoolId indexed poolId,
        IStrategy strategy,
        int24 tickLower,
        int24 tickUpper,
        uint128 liquidity
    );
    event Rebalanced(
        uint256 indexed id, int24 oldLower, int24 oldUpper, int24 newLower, int24 newUpper, uint128 liquidity
    );
    /// @notice A position was measured against its benchmark. Values are in token1 at the pool price.
    event Crystallized(
        uint256 indexed id,
        IStrategy indexed strategy,
        uint256 actualValue,
        uint256 benchValue,
        uint256 fee0,
        uint256 fee1
    );
    event Withdrawn(uint256 indexed id, address indexed owner, uint256 amount0, uint256 amount1);
    event Migrated(uint256 indexed id, IStrategy indexed from, IStrategy indexed to);
    event GuardrailsUpdated(uint256 indexed id, Guardrails rails);
    event AutoRebalanceSet(uint256 indexed id, bool enabled);
    event Claimed(address indexed author, Currency indexed currency, uint256 amount);

    // ───────────────────────────── errors ─────────────────────────────

    error UnknownPool();
    error UnknownStrategy();
    error UnknownPosition();
    error AlreadyRegistered();
    error FeeTooHigh();
    error BadGuardrails();
    error GuardrailViolated();
    error TwapDeviationExceeded();
    error RateLimited();
    error NothingToDo();
    error ZeroLiquidity();
    error Underdeployed();
    error NoClosedBlock();
    error NotOwner();
    error BadValue();
    error OnlySelf();

    constructor(IPoolManager _poolManager) BaseHook(_poolManager) {}

    receive() external payable {}

    // ───────────────────────────── hooks ──────────────────────────────

    function getHookPermissions() public pure override returns (Hooks.Permissions memory) {
        return Hooks.Permissions({
            beforeInitialize: false,
            afterInitialize: true,
            beforeAddLiquidity: false,
            afterAddLiquidity: false,
            beforeRemoveLiquidity: false,
            afterRemoveLiquidity: false,
            beforeSwap: false,
            afterSwap: true,
            beforeDonate: false,
            afterDonate: false,
            beforeSwapReturnDelta: false,
            afterSwapReturnDelta: false,
            afterAddLiquidityReturnDelta: false,
            afterRemoveLiquidityReturnDelta: false
        });
    }

    function _afterInitialize(address, PoolKey calldata key, uint160, int24 tick) internal override returns (bytes4) {
        PoolId poolId = key.toId();
        poolKeys[poolId] = key;
        // casting to 'uint32' matches Uniswap v3/v4 oracle timestamp truncation (valid until 2106)
        // forge-lint: disable-next-line(unsafe-typecast)
        _telemetry[poolId].write(uint32(block.timestamp), tick, 0, 0);
        return BaseHook.afterInitialize.selector;
    }

    function _afterSwap(address, PoolKey calldata key, SwapParams calldata, BalanceDelta, bytes calldata)
        internal
        override
        returns (bytes4, int128)
    {
        PoolId poolId = key.toId();
        (, int24 tick,,) = poolManager.getSlot0(poolId);
        (uint256 fg0, uint256 fg1) = poolManager.getFeeGrowthGlobals(poolId);
        // casting to 'uint32' matches Uniswap v3/v4 oracle timestamp truncation (valid until 2106)
        // forge-lint: disable-next-line(unsafe-typecast)
        _telemetry[poolId].write(uint32(block.timestamp), tick, fg0, fg1);

        // Keeperless round-robin pass over opted-in positions. Isolated in a gas-bounded try/catch
        // so swaps and router quotes never revert (even against gas-griefing strategies), while
        // strategies still see only the last closed block.
        uint256[] storage queue = _autoQueue[poolId];
        uint256 len = queue.length;
        if (len != 0) {
            uint256 checks = len < MAX_AUTO_CHECKS_PER_SWAP ? len : MAX_AUTO_CHECKS_PER_SWAP;
            uint256 cursor = _autoCursor[poolId];
            uint256 rebalanced = 0;
            for (uint256 i = 0; i < checks && rebalanced < MAX_AUTO_REBALANCES_PER_SWAP; ++i) {
                uint256 qLen = queue.length;
                if (qLen == 0) break;
                cursor %= qLen;
                uint256 posId = queue[cursor];
                cursor = (cursor + 1) % qLen;
                try this._tryAutoRebalance{gas: AUTO_REBALANCE_GAS_LIMIT}(posId) returns (bool moved) {
                    if (moved) ++rebalanced;
                } catch {}
            }
            _autoCursor[poolId] = cursor;
        }
        return (BaseHook.afterSwap.selector, 0);
    }

    // ─────────────────────────── strategies ───────────────────────────

    /// @notice Register a strategy. The caller becomes its author and fee recipient.
    function registerStrategy(IStrategy strategy, uint16 perfFeeBps) external {
        if (address(strategy).code.length == 0) revert UnknownStrategy();
        if (strategies[strategy].author != address(0)) revert AlreadyRegistered();
        if (perfFeeBps > MAX_PERF_FEE_BPS) revert FeeTooHigh();
        strategies[strategy] = StrategyInfo({author: msg.sender, perfFeeBps: perfFeeBps, wins: 0, ties: 0, losses: 0});
        emit StrategyRegistered(strategy, msg.sender, perfFeeBps);
    }

    /// @notice Claim accrued performance fees.
    function claim(Currency currency) external returns (uint256 amount) {
        amount = owed[msg.sender][currency];
        owed[msg.sender][currency] = 0;
        if (amount != 0) currency.transfer(msg.sender, amount);
        emit Claimed(msg.sender, currency, amount);
    }

    // ───────────────────────────── LP API ─────────────────────────────

    /// @notice Open a position and delegate its range to `strategy`.
    /// @dev Pulls up to `amount0Max` / `amount1Max`. Whatever the starting range cannot use stays
    /// idle for the position and is returned on withdrawal. Fee-on-transfer tokens are not supported.
    /// When `autoRebalance` is true, the position joins the pool's bounded keeperless `afterSwap` queue.
    function deposit(
        PoolKey calldata key,
        IStrategy strategy,
        Guardrails calldata rails,
        int24 tickLower,
        int24 tickUpper,
        uint256 amount0Max,
        uint256 amount1Max,
        bool autoRebalance
    ) external payable returns (uint256 id) {
        PoolId poolId = key.toId();
        if (poolKeys[poolId].tickSpacing == 0) revert UnknownPool();
        if (strategies[strategy].author == address(0)) revert UnknownStrategy();
        if (!rails.valid(key.tickSpacing)) revert BadGuardrails();
        if (!rails.fits(key.tickSpacing, tickLower, tickUpper)) revert GuardrailViolated();

        if (key.currency0.isAddressZero()) {
            if (msg.value != amount0Max) revert BadValue();
        } else {
            if (msg.value != 0) revert BadValue();
            if (amount0Max != 0) {
                SafeTransferLib.safeTransferFrom(
                    ERC20(Currency.unwrap(key.currency0)), msg.sender, address(this), amount0Max
                );
            }
        }
        if (amount1Max != 0) {
            SafeTransferLib.safeTransferFrom(
                ERC20(Currency.unwrap(key.currency1)), msg.sender, address(this), amount1Max
            );
        }

        id = nextId++;
        Position storage p = _positions[id];
        p.owner = msg.sender;
        p.strategy = strategy;
        p.poolId = poolId;
        p.rails = rails;
        p.tickLower = tickLower;
        p.tickUpper = tickUpper;
        p.idle0 = amount0Max;
        p.idle1 = amount1Max;

        poolManager.unlock(abi.encode(Action.Deposit, id, int24(0), int24(0), IStrategy(address(0))));
        if (autoRebalance) _setAutoRebalance(poolId, id, true);
        emit Deposited(id, msg.sender, poolId, strategy, tickLower, tickUpper, p.liquidity);
    }

    /// @notice Close a position. Settles the performance fee and returns everything else to the owner.
    function withdraw(uint256 id) external returns (uint256 amount0, uint256 amount1) {
        Position storage p = _positions[id];
        if (p.owner != msg.sender) revert NotOwner();
        PoolId poolId = p.poolId;
        PoolKey memory key = poolKeys[poolId];

        bytes memory ret =
            poolManager.unlock(abi.encode(Action.Withdraw, id, int24(0), int24(0), IStrategy(address(0))));
        (amount0, amount1) = abi.decode(ret, (uint256, uint256));
        if (_autoIndexPlusOne[id] != 0) _setAutoRebalance(poolId, id, false);
        delete _positions[id];

        if (amount0 != 0) key.currency0.transfer(msg.sender, amount0);
        if (amount1 != 0) key.currency1.transfer(msg.sender, amount1);
        emit Withdrawn(id, msg.sender, amount0, amount1);
    }

    /// @notice Hand the position to a different strategy. The outgoing strategy is paid on what it
    /// earned above benchmark, and the benchmark restarts from the position as it stands.
    function migrate(uint256 id, IStrategy newStrategy) external {
        Position storage p = _positions[id];
        if (p.owner != msg.sender) revert NotOwner();
        if (strategies[newStrategy].author == address(0)) revert UnknownStrategy();
        IStrategy old = p.strategy;
        poolManager.unlock(abi.encode(Action.Migrate, id, int24(0), int24(0), newStrategy));
        emit Migrated(id, old, newStrategy);
    }

    /// @notice Change the limits on a position. The current range must fit the new width limits.
    function setGuardrails(uint256 id, Guardrails calldata rails) external {
        Position storage p = _positions[id];
        if (p.owner != msg.sender) revert NotOwner();
        int24 spacing = poolKeys[p.poolId].tickSpacing;
        if (!rails.valid(spacing)) revert BadGuardrails();
        if (!rails.fits(spacing, p.tickLower, p.tickUpper)) revert GuardrailViolated();
        p.rails = rails;
        emit GuardrailsUpdated(id, rails);
    }

    /// @notice Opt a position in or out of keeperless rebalancing inside `afterSwap`.
    function setAutoRebalance(uint256 id, bool enabled) external {
        Position storage p = _positions[id];
        if (p.owner != msg.sender) revert NotOwner();
        _setAutoRebalance(p.poolId, id, enabled);
    }

    // ─────────────────────────── rebalancing ──────────────────────────

    /// @notice Ask the position's strategy where the range should be and move it there if the
    /// guardrails allow. Anyone can call this.
    /// @dev The strategy sees the pool as of the last closed block. The move itself never swaps.
    function poke(uint256 id) external {
        Position storage p = _positions[id];
        if (p.owner == address(0)) revert UnknownPosition();
        (int24 oldLower, int24 oldUpper) = (p.tickLower, p.tickUpper);
        (int24 newLower, int24 newUpper) = _propose(p);

        poolManager.unlock(abi.encode(Action.Rebalance, id, newLower, newUpper, IStrategy(address(0))));
        emit Rebalanced(id, oldLower, oldUpper, newLower, newUpper, p.liquidity);
    }

    /// @dev Self-only entrypoint called by `_afterSwap` inside a try/catch so any strategy or
    /// guardrail failure rolls back only this position and never reverts the swap.
    function _tryAutoRebalance(uint256 id) external returns (bool) {
        if (msg.sender != address(this)) revert OnlySelf();
        Position storage p = _positions[id];
        if (p.owner == address(0)) return false;
        (int24 oldLower, int24 oldUpper) = (p.tickLower, p.tickUpper);
        (int24 newLower, int24 newUpper) = _propose(p);
        _executeRebalance(poolKeys[p.poolId], id, p, newLower, newUpper);
        emit Rebalanced(id, oldLower, oldUpper, newLower, newUpper, p.liquidity);
        return true;
    }

    /// @dev Consult the strategy, enforce guardrails, TWAP deviation, and daily rate limit.
    function _propose(Position storage p) internal returns (int24 newLower, int24 newUpper) {
        (
            int24 spacing,
            Guardrails memory rails,
            int24 decisionTick,
            int24 twap,
            bool hasTwap,
            bool move,
            int24 lo,
            int24 hi
        ) = _consult(p);
        (newLower, newUpper) = (lo, hi);
        if (!move) revert NothingToDo();
        if (hasTwap && !rails.withinTwap(decisionTick, twap)) revert TwapDeviationExceeded();
        if (!rails.allows(spacing, p.tickLower, p.tickUpper, newLower, newUpper)) revert GuardrailViolated();

        (bool ok, uint32 day, uint16 moves) = rails.rate(p.lastMoveDay, p.movesToday, block.timestamp);
        if (!ok) revert RateLimited();
        p.lastMoveDay = day;
        p.movesToday = moves;
    }

    /// @notice What `poke` would do right now, without doing it.
    /// @return move The strategy wants to move.
    /// @return allowed The move passes the guardrails, TWAP deviation check, and rate limit.
    function previewPoke(uint256 id) external view returns (bool move, bool allowed, int24 newLower, int24 newUpper) {
        Position storage p = _positions[id];
        if (p.owner == address(0)) revert UnknownPosition();
        int24 spacing;
        Guardrails memory rails;
        int24 decisionTick;
        int24 twap;
        bool hasTwap;
        (spacing, rails, decisionTick, twap, hasTwap, move, newLower, newUpper) = _consult(p);
        if (move) {
            (bool ok,,) = rails.rate(p.lastMoveDay, p.movesToday, block.timestamp);
            allowed = ok && (!hasTwap || rails.withinTwap(decisionTick, twap))
                && rails.allows(spacing, p.tickLower, p.tickUpper, newLower, newUpper);
        }
    }

    function _consult(Position storage p)
        internal
        view
        returns (
            int24 spacing,
            Guardrails memory rails,
            int24 decisionTick,
            int24 twap,
            bool hasTwap,
            bool move,
            int24 newLower,
            int24 newUpper
        )
    {
        spacing = poolKeys[p.poolId].tickSpacing;
        rails = p.rails;
        (Telemetry.Observation[] memory obs, uint256 end, uint32 nowTs, bool ok) = _closedObs(p.poolId);
        if (!ok) revert NoClosedBlock();
        StrategyInput memory input = StrategyInputLib.build(obs, end, p.tickLower, p.tickUpper, spacing, rails);
        decisionTick = input.tick;
        (twap, hasTwap) = Telemetry.twapTick(obs, end, LOOKBACK, nowTs);
        (move, newLower, newUpper) = p.strategy.nextRange{gas: STRATEGY_GAS_LIMIT}(input);
        if (newLower == p.tickLower && newUpper == p.tickUpper) move = false;
    }

    // ───────────────────────────── views ──────────────────────────────

    function getPosition(uint256 id) external view returns (Position memory) {
        return _positions[id];
    }

    function isAutoRebalance(uint256 id) external view returns (bool) {
        return _autoIndexPlusOne[id] != 0;
    }

    function autoQueueLength(PoolId poolId) external view returns (uint256) {
        return _autoQueue[poolId].length;
    }

    function autoQueueAt(PoolId poolId, uint256 index) external view returns (uint256) {
        return _autoQueue[poolId][index];
    }

    /// @notice The most recent `n` observations for a pool, oldest first.
    function observe(PoolId poolId, uint16 n) external view returns (Telemetry.Observation[] memory) {
        return _telemetry[poolId].last(n);
    }

    function observationCount(PoolId poolId) external view returns (uint16) {
        return _telemetry[poolId].count;
    }

    /// @notice Closed-block time-weighted average tick over the telemetry lookback window.
    function twapTick(PoolId poolId) public view returns (int24 tick, bool hasTwap) {
        (Telemetry.Observation[] memory obs, uint256 end, uint32 nowTs, bool ok) = _closedObs(poolId);
        if (!ok) return (obs.length == 0 ? int24(0) : obs[0].tick, false);
        return Telemetry.twapTick(obs, end, LOOKBACK, nowTs);
    }

    /// @notice SqrtPriceX96 used to value actual and benchmark token balances for performance fees.
    /// Uses closed-block telemetry TWAP when available, falling back to spot price in the initial block.
    function valuationSqrtPriceX96(PoolId poolId) public view returns (uint160) {
        (int24 twap, bool hasTwap) = twapTick(poolId);
        if (hasTwap) return TickMath.getSqrtPriceAtTick(twap);
        (uint160 spot,,,) = poolManager.getSlot0(poolId);
        return spot;
    }

    /// @notice Live value of a position and of its benchmark, in token1 at the valuation (TWAP) price.
    function performance(uint256 id) external view returns (uint256 actualValue, uint256 benchValue) {
        Position storage p = _positions[id];
        if (p.owner == address(0)) revert UnknownPosition();
        (uint160 spotSqrtPriceX96,,,) = poolManager.getSlot0(p.poolId);
        uint160 valSqrtPriceX96 = valuationSqrtPriceX96(p.poolId);

        (uint256 a0, uint256 a1) = RangeMath.amountsFor(spotSqrtPriceX96, p.tickLower, p.tickUpper, p.liquidity);
        bytes32 key = V4Position.calculatePositionKey(address(this), p.tickLower, p.tickUpper, bytes32(id));
        (, uint256 last0, uint256 last1) = poolManager.getPositionInfo(p.poolId, key);
        (uint256 now0, uint256 now1) = poolManager.getFeeGrowthInside(p.poolId, p.tickLower, p.tickUpper);
        unchecked {
            now0 -= last0;
            now1 -= last1;
        }
        a0 += FullMath.mulDiv(now0, p.liquidity, FixedPoint128.Q128);
        a1 += FullMath.mulDiv(now1, p.liquidity, FixedPoint128.Q128);

        (uint256 b0, uint256 b1, uint256 s0, uint256 s1) = _benchTotals(p, spotSqrtPriceX96);
        actualValue = RangeMath.valueIn1(valSqrtPriceX96, a0 + s0 + p.idle0, a1 + s1 + p.idle1);
        benchValue = RangeMath.valueIn1(valSqrtPriceX96, b0, b1);
    }

    // ─────────────────────────── unlock flow ──────────────────────────

    function unlockCallback(bytes calldata data) external onlyPoolManager returns (bytes memory) {
        (Action action, uint256 id, int24 newLower, int24 newUpper, IStrategy newStrategy) =
            abi.decode(data, (Action, uint256, int24, int24, IStrategy));
        Position storage p = _positions[id];
        PoolKey memory key = poolKeys[p.poolId];
        if (action == Action.Rebalance) {
            _executeRebalance(key, id, p, newLower, newUpper);
            return abi.encode(uint256(0), uint256(0));
        }

        Session memory s = Session({avail0: p.idle0, avail1: p.idle1, net0: 0, net1: 0});
        uint256 out0 = 0;
        uint256 out1 = 0;

        if (action != Action.Deposit) {
            // Withdraw and Migrate both measure the position against its benchmark first.
            _crystallize(key, id, p, s);
            if (action == Action.Withdraw) {
                (out0, out1) = (s.avail0, s.avail1);
                (s.avail0, s.avail1) = (0, 0);
            } else {
                p.strategy = newStrategy;
            }
        }
        if (action != Action.Withdraw) {
            _place(key, id, p, s, p.tickLower, p.tickUpper, SENTINEL);
            _rebase(key, id, p, s);
        }

        _settle(key.currency0, s.net0);
        _settle(key.currency1, s.net1);
        p.idle0 = s.avail0;
        p.idle1 = s.avail1;
        return abi.encode(out0, out1);
    }

    function _executeRebalance(PoolKey memory key, uint256 id, Position storage p, int24 newLower, int24 newUpper)
        internal
    {
        Session memory s = Session({avail0: p.idle0, avail1: p.idle1, net0: 0, net1: 0});
        _pull(key, id, p, s);
        _place(key, id, p, s, newLower, newUpper, 0);
        _requireDeployed(p, s);
        _settle(key.currency0, s.net0);
        _settle(key.currency1, s.net1);
        p.idle0 = s.avail0;
        p.idle1 = s.avail1;
    }

    /// @dev Pull the position and its sentinel out of the pool and settle up against the benchmark.
    function _crystallize(PoolKey memory key, uint256 id, Position storage p, Session memory s) internal {
        (uint160 spotSqrtPriceX96,,,) = poolManager.getSlot0(p.poolId);
        uint160 valSqrtPriceX96 = valuationSqrtPriceX96(p.poolId);
        // Read the benchmark before the sentinel goes, while its ticks are still initialised.
        (uint256 b0, uint256 b1,,) = _benchTotals(p, spotSqrtPriceX96);
        _pull(key, id, p, s);
        _modify(key, p.benchLower, p.benchUpper, -int256(uint256(SENTINEL)), _benchSalt(id), s);
        _chargeFee(key, id, p, s, RangeMath.valueIn1(valSqrtPriceX96, b0, b1), valSqrtPriceX96);
    }

    /// @dev Remove all of the position's liquidity, collecting its fees.
    function _pull(PoolKey memory key, uint256 id, Position storage p, Session memory s) internal {
        uint128 liquidity = p.liquidity;
        if (liquidity == 0) return;
        p.liquidity = 0;
        _modify(key, p.tickLower, p.tickUpper, -int256(uint256(liquidity)), bytes32(id), s);
    }

    /// @dev Put as much of the available balance as possible into the given range. Never swaps.
    /// Reserves `reserve` units of liquidity (SENTINEL on deposit/migrate) from the same range so
    /// `_rebase` can always fund the 1-unit sentinel regardless of pool price or token decimals.
    function _place(
        PoolKey memory key,
        uint256 id,
        Position storage p,
        Session memory s,
        int24 lower,
        int24 upper,
        uint128 reserve
    ) internal {
        (uint160 sqrtPriceX96,,,) = poolManager.getSlot0(p.poolId);
        uint128 liquidity = RangeMath.liquidityFor(
            sqrtPriceX96, lower, upper, s.avail0 > DUST ? s.avail0 - DUST : 0, s.avail1 > DUST ? s.avail1 - DUST : 0
        );
        // A range the position's tokens cannot fund (above sentinel reserve) would leave the LP idle.
        if (liquidity <= reserve) revert ZeroLiquidity();
        liquidity -= reserve;
        p.tickLower = lower;
        p.tickUpper = upper;
        p.liquidity = liquidity;
        _modify(key, lower, upper, int256(uint256(liquidity)), bytes32(id), s);
    }

    /// @dev After a strategy-driven move, enough of the position must be in the pool.
    function _requireDeployed(Position storage p, Session memory s) internal view {
        (uint160 sqrtPriceX96,,,) = poolManager.getSlot0(p.poolId);
        (uint256 d0, uint256 d1) = RangeMath.amountsFor(sqrtPriceX96, p.tickLower, p.tickUpper, p.liquidity);
        Guardrails memory rails = p.rails;
        if (!rails.deployedEnough(
                RangeMath.valueIn1(sqrtPriceX96, d0, d1), RangeMath.valueIn1(sqrtPriceX96, s.avail0, s.avail1)
            )) revert Underdeployed();
    }

    /// @dev Start a fresh benchmark at the position's current range and total liquidity (active + sentinel).
    function _rebase(PoolKey memory key, uint256 id, Position storage p, Session memory s) internal {
        _modify(key, p.tickLower, p.tickUpper, int256(uint256(SENTINEL)), _benchSalt(id), s);
        p.benchLower = p.tickLower;
        p.benchUpper = p.tickUpper;
        p.benchLiquidity = p.liquidity + SENTINEL;
        p.benchIdle0 = s.avail0;
        p.benchIdle1 = s.avail1;
        (p.benchFeeGrowthInside0X128, p.benchFeeGrowthInside1X128) =
            poolManager.getFeeGrowthInside(p.poolId, p.tickLower, p.tickUpper);
    }

    /// @dev What the LP would hold now had the position never moved (b0, b1), plus the exact live
    /// principal and accrued fees held by the 1-unit sentinel position (s0, s1).
    function _benchTotals(Position storage p, uint160 sqrtPriceX96)
        internal
        view
        returns (uint256 b0, uint256 b1, uint256 s0, uint256 s1)
    {
        uint128 benchLiq = p.benchLiquidity;
        (uint256 p0, uint256 p1) = RangeMath.amountsFor(sqrtPriceX96, p.benchLower, p.benchUpper, benchLiq);
        (uint256 fg0, uint256 fg1) = poolManager.getFeeGrowthInside(p.poolId, p.benchLower, p.benchUpper);
        unchecked {
            fg0 -= p.benchFeeGrowthInside0X128;
            fg1 -= p.benchFeeGrowthInside1X128;
        }
        b0 = p0 + p.benchIdle0 + FullMath.mulDiv(fg0, benchLiq, FixedPoint128.Q128);
        b1 = p1 + p.benchIdle1 + FullMath.mulDiv(fg1, benchLiq, FixedPoint128.Q128);
        // Exact floor identity: floor(floor(L * f) / L) == floor(f) == amountsFor(..., SENTINEL=1).
        s0 = p0 / benchLiq + (fg0 >> 128);
        s1 = p1 / benchLiq + (fg1 >> 128);
    }

    /// @dev Pay the strategy author a share of value above benchmark, taken pro rata from both tokens.
    function _chargeFee(
        PoolKey memory key,
        uint256 id,
        Position storage p,
        Session memory s,
        uint256 bench,
        uint160 sqrtPriceX96
    ) internal {
        IStrategy strategy = p.strategy;
        StrategyInfo storage info = strategies[strategy];
        uint256 actual = RangeMath.valueIn1(sqrtPriceX96, s.avail0, s.avail1);
        uint256 fee0 = 0;
        uint256 fee1 = 0;
        uint256 tol = RangeMath.valueIn1(sqrtPriceX96, 3, TIE_TOLERANCE);
        if (actual > bench && actual - bench > tol) {
            uint256 feeValue = FullMath.mulDiv(actual - bench, info.perfFeeBps, 10_000);
            fee0 = FullMath.mulDiv(s.avail0, feeValue, actual);
            fee1 = FullMath.mulDiv(s.avail1, feeValue, actual);
            s.avail0 -= fee0;
            s.avail1 -= fee1;
            owed[info.author][key.currency0] += fee0;
            owed[info.author][key.currency1] += fee1;
            info.wins += 1;
        } else if (bench > actual && bench - actual > tol) {
            info.losses += 1;
        } else {
            info.ties += 1;
        }
        emit Crystallized(id, strategy, actual, bench, fee0, fee1);
    }

    function _modify(
        PoolKey memory key,
        int24 lower,
        int24 upper,
        int256 liquidityDelta,
        bytes32 salt,
        Session memory s
    ) internal {
        (BalanceDelta delta,) = poolManager.modifyLiquidity(
            key,
            ModifyLiquidityParams({tickLower: lower, tickUpper: upper, liquidityDelta: liquidityDelta, salt: salt}),
            ""
        );
        int256 d0 = delta.amount0();
        int256 d1 = delta.amount1();
        s.net0 += d0;
        s.net1 += d1;
        s.avail0 = _apply(s.avail0, d0);
        s.avail1 = _apply(s.avail1, d1);
    }

    function _settle(Currency currency, int256 net) internal {
        if (net > 0) {
            // casting to 'uint256' is safe because net > 0
            // forge-lint: disable-next-line(unsafe-typecast)
            poolManager.take(currency, address(this), uint256(net));
        } else if (net < 0) {
            // casting to 'uint256' is safe because net < 0 (and pool deltas fit in int128)
            // forge-lint: disable-next-line(unsafe-typecast)
            uint256 amount = uint256(-net);
            poolManager.sync(currency);
            if (currency.isAddressZero()) {
                poolManager.settle{value: amount}();
            } else {
                currency.transfer(address(poolManager), amount);
                poolManager.settle();
            }
        }
    }

    function _setAutoRebalance(PoolId poolId, uint256 id, bool enabled) internal {
        uint256 idxPlusOne = _autoIndexPlusOne[id];
        if (enabled) {
            if (idxPlusOne != 0) return;
            uint256[] storage queue = _autoQueue[poolId];
            queue.push(id);
            _autoIndexPlusOne[id] = queue.length;
        } else {
            if (idxPlusOne == 0) return;
            uint256[] storage queue = _autoQueue[poolId];
            uint256 idx = idxPlusOne - 1;
            uint256 lastIdx = queue.length - 1;
            if (idx != lastIdx) {
                uint256 movedId = queue[lastIdx];
                queue[idx] = movedId;
                _autoIndexPlusOne[movedId] = idx + 1;
            }
            queue.pop();
            _autoIndexPlusOne[id] = 0;
        }
        emit AutoRebalanceSet(id, enabled);
    }

    /// @dev Returns the telemetry slice ending at the last closed block. An observation written in the
    /// current block is skipped so same-block swaps cannot steer strategy decisions or TWAP valuation.
    function _closedObs(PoolId poolId)
        internal
        view
        returns (Telemetry.Observation[] memory obs, uint256 end, uint32 nowTs, bool ok)
    {
        obs = _telemetry[poolId].last(LOOKBACK + 1);
        if (obs.length == 0) return (obs, 0, 0, false);
        end = obs.length - 1;
        // casting to 'uint32' matches Telemetry observation timestamps (valid until 2106)
        // forge-lint: disable-next-line(unsafe-typecast)
        nowTs = uint32(block.timestamp);
        if (obs[end].timestamp == nowTs) {
            if (end == 0) return (obs, 0, nowTs, false);
            end -= 1;
        }
        ok = true;
    }

    function _benchSalt(uint256 id) internal pure returns (bytes32) {
        return keccak256(abi.encode("leash.bench", id));
    }

    /// @dev Checked: reverts if a placement would spend more than the position has.
    function _apply(uint256 balance, int256 delta) internal pure returns (uint256) {
        if (delta >= 0) {
            // casting to 'uint256' is safe because delta >= 0
            // forge-lint: disable-next-line(unsafe-typecast)
            return balance + uint256(delta);
        }
        // casting to 'uint256' is safe because delta < 0 (and pool deltas fit in int128)
        // forge-lint: disable-next-line(unsafe-typecast)
        return balance - uint256(-delta);
    }
}
