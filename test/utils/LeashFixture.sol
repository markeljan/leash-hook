// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {Deployers} from "@uniswap/v4-core/test/utils/Deployers.sol";
import {PoolSwapTest} from "@uniswap/v4-core/src/test/PoolSwapTest.sol";
import {MockERC20} from "solmate/src/test/utils/mocks/MockERC20.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {PoolId} from "@uniswap/v4-core/src/types/PoolId.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {ModifyLiquidityParams, SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";

import {LeashHook} from "../../src/LeashHook.sol";
import {Backtester} from "../../src/lens/Backtester.sol";
import {HoldStrategy} from "../../src/strategies/HoldStrategy.sol";
import {TrailingRangeStrategy} from "../../src/strategies/TrailingRangeStrategy.sol";
import {VolatilityWidthStrategy} from "../../src/strategies/VolatilityWidthStrategy.sol";
import {IStrategy} from "../../src/interfaces/IStrategy.sol";
import {Guardrails} from "../../src/types/LeashTypes.sol";

/// @notice Real PoolManager, one 0.30% / spacing-60 pool at price 1, deep background liquidity,
/// the hook, all three reference strategies, and a funded LP.
abstract contract LeashFixture is Test, Deployers {
    using StateLibrary for IPoolManager;

    LeashHook internal hook;
    Backtester internal lens;
    HoldStrategy internal hold;
    TrailingRangeStrategy internal trailing;
    VolatilityWidthStrategy internal volatility;
    PoolId internal poolId;

    address internal author = makeAddr("author");
    address internal lp = makeAddr("lp");

    uint16 internal constant PERF_FEE_BPS = 1_000;
    uint256 internal constant DEPOSIT = 10 ether;
    int24 internal constant LOWER = -120;
    int24 internal constant UPPER = 120;

    function setUp() public virtual {
        vm.warp(1_800_000_000);
        deployFreshManagerAndRouters();
        deployMintAndApprove2Currencies();

        address hookAddress =
            address(uint160(Hooks.AFTER_INITIALIZE_FLAG | Hooks.AFTER_SWAP_FLAG) ^ (uint160(0x1ea5) << 144));
        deployCodeTo("LeashHook.sol:LeashHook", abi.encode(manager), hookAddress);
        hook = LeashHook(payable(hookAddress));
        lens = new Backtester(hook);

        (key, poolId) = initPool(currency0, currency1, IHooks(hookAddress), 3000, SQRT_PRICE_1_1);
        modifyLiquidityRouter.modifyLiquidity(
            key,
            ModifyLiquidityParams({tickLower: -6000, tickUpper: 6000, liquidityDelta: 1_000_000 ether, salt: 0}),
            ZERO_BYTES
        );

        hold = new HoldStrategy();
        trailing = new TrailingRangeStrategy();
        volatility = new VolatilityWidthStrategy();
        vm.startPrank(author);
        hook.registerStrategy(hold, PERF_FEE_BPS);
        hook.registerStrategy(trailing, PERF_FEE_BPS);
        hook.registerStrategy(volatility, PERF_FEE_BPS);
        vm.stopPrank();

        _fund(lp, 1_000 ether);
    }

    function _fund(address who, uint256 amount) internal {
        MockERC20(Currency.unwrap(currency0)).transfer(who, amount);
        MockERC20(Currency.unwrap(currency1)).transfer(who, amount);
        vm.startPrank(who);
        MockERC20(Currency.unwrap(currency0)).approve(address(hook), type(uint256).max);
        MockERC20(Currency.unwrap(currency1)).approve(address(hook), type(uint256).max);
        vm.stopPrank();
    }

    function _rails() internal pure returns (Guardrails memory) {
        return Guardrails({
            minWidth: 60, maxWidth: 600, maxDrift: 600, maxMovesPerDay: 2, minDeployedBps: 5_000, maxTwapDeviation: 400
        });
    }

    function _deposit(IStrategy strategy, Guardrails memory rails) internal returns (uint256 id) {
        vm.prank(lp);
        id = hook.deposit(key, strategy, rails, LOWER, UPPER, DEPOSIT, DEPOSIT, false);
    }

    function _depositAuto(IStrategy strategy, Guardrails memory rails) internal returns (uint256 id) {
        vm.prank(lp);
        id = hook.deposit(key, strategy, rails, LOWER, UPPER, DEPOSIT, DEPOSIT, true);
    }

    function _tick() internal view returns (int24 tick) {
        (, tick,,) = manager.getSlot0(poolId);
    }

    /// @dev Swap until the pool price reaches the price at `target`.
    function _moveTo(int24 target) internal {
        bool zeroForOne = target < _tick();
        swapRouter.swap(
            key,
            SwapParams({
                zeroForOne: zeroForOne, amountSpecified: -1e30, sqrtPriceLimitX96: TickMath.getSqrtPriceAtTick(target)
            }),
            PoolSwapTest.TestSettings({takeClaims: false, settleUsingBurn: false}),
            ZERO_BYTES
        );
    }

    /// @dev Advance time, then move price. Each call lands in its own telemetry slot.
    function _step(int24 target) internal {
        skip(12);
        _moveTo(target);
    }

    /// @dev Poke from the block after the last swap, as a keeper would.
    function _poke(uint256 id) internal {
        skip(12);
        hook.poke(id);
    }

    function _balance(Currency currency, address who) internal view returns (uint256) {
        return MockERC20(Currency.unwrap(currency)).balanceOf(who);
    }
}
