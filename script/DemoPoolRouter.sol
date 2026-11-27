// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {Currency, CurrencyLibrary} from "@uniswap/v4-core/src/types/Currency.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {ModifyLiquidityParams, SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {SafeTransferLib} from "solmate/src/utils/SafeTransferLib.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";

/// @title DemoPoolRouter
/// @notice Lightweight Uniswap v4 router for seeding background liquidity and running demo swaps
/// against LeashHook pools on Anvil and Unichain Sepolia.
contract DemoPoolRouter is IUnlockCallback {
    using PoolIdLibrary for PoolKey;
    using StateLibrary for IPoolManager;
    using CurrencyLibrary for Currency;

    IPoolManager public immutable poolManager;

    enum Mode {
        Liquidity,
        Swap
    }

    error OnlyPoolManager();
    error InvalidAmount();

    constructor(IPoolManager _poolManager) {
        poolManager = _poolManager;
    }

    function addLiquidity(PoolKey calldata key, int24 tickLower, int24 tickUpper, int256 liquidityDelta)
        external
        returns (int256 amount0Delta, int256 amount1Delta)
    {
        if (liquidityDelta <= 0) revert InvalidAmount();
        bytes memory ret = poolManager.unlock(
            abi.encode(
                Mode.Liquidity,
                msg.sender,
                key,
                abi.encode(
                    ModifyLiquidityParams({
                        tickLower: tickLower,
                        tickUpper: tickUpper,
                        liquidityDelta: liquidityDelta,
                        salt: bytes32(uint256(uint160(msg.sender)))
                    })
                )
            )
        );
        return abi.decode(ret, (int256, int256));
    }

    function swapToTick(PoolKey calldata key, int24 targetTick, uint256 maxAmountIn)
        external
        returns (int256 amount0Delta, int256 amount1Delta)
    {
        if (maxAmountIn == 0 || maxAmountIn > uint256(type(int256).max)) revert InvalidAmount();
        (, int24 currentTick,,) = poolManager.getSlot0(key.toId());
        if (targetTick == currentTick) return (0, 0);
        bool zeroForOne = targetTick < currentTick;
        SwapParams memory params = SwapParams({
            zeroForOne: zeroForOne,
            // casting to 'int256' is safe because maxAmountIn <= type(int256).max
            // forge-lint: disable-next-line(unsafe-typecast)
            amountSpecified: -int256(maxAmountIn),
            sqrtPriceLimitX96: TickMath.getSqrtPriceAtTick(targetTick)
        });
        bytes memory ret = poolManager.unlock(abi.encode(Mode.Swap, msg.sender, key, abi.encode(params)));
        return abi.decode(ret, (int256, int256));
    }

    function swapExactIn(PoolKey calldata key, bool zeroForOne, uint256 amountIn)
        external
        returns (int256 amount0Delta, int256 amount1Delta)
    {
        if (amountIn == 0 || amountIn > uint256(type(int256).max)) revert InvalidAmount();
        SwapParams memory params = SwapParams({
            zeroForOne: zeroForOne,
            // casting to 'int256' is safe because amountIn <= type(int256).max
            // forge-lint: disable-next-line(unsafe-typecast)
            amountSpecified: -int256(amountIn),
            sqrtPriceLimitX96: zeroForOne ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1
        });
        bytes memory ret = poolManager.unlock(abi.encode(Mode.Swap, msg.sender, key, abi.encode(params)));
        return abi.decode(ret, (int256, int256));
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != address(poolManager)) revert OnlyPoolManager();
        (Mode mode, address payer, PoolKey memory key, bytes memory payload) =
            abi.decode(data, (Mode, address, PoolKey, bytes));

        BalanceDelta delta;
        if (mode == Mode.Liquidity) {
            ModifyLiquidityParams memory params = abi.decode(payload, (ModifyLiquidityParams));
            (delta,) = poolManager.modifyLiquidity(key, params, "");
        } else {
            SwapParams memory params = abi.decode(payload, (SwapParams));
            delta = poolManager.swap(key, params, "");
        }

        int256 d0 = delta.amount0();
        int256 d1 = delta.amount1();
        _settleOrTake(key.currency0, payer, d0);
        _settleOrTake(key.currency1, payer, d1);
        return abi.encode(d0, d1);
    }

    function _settleOrTake(Currency currency, address payer, int256 delta) internal {
        if (delta < 0) {
            // casting to 'uint256' is safe because delta < 0 (and BalanceDelta fits in int128)
            // forge-lint: disable-next-line(unsafe-typecast)
            uint256 amount = uint256(-delta);
            poolManager.sync(currency);
            SafeTransferLib.safeTransferFrom(ERC20(Currency.unwrap(currency)), payer, address(poolManager), amount);
            poolManager.settle();
        } else if (delta > 0) {
            // casting to 'uint256' is safe because delta > 0
            // forge-lint: disable-next-line(unsafe-typecast)
            poolManager.take(currency, payer, uint256(delta));
        }
    }
}
