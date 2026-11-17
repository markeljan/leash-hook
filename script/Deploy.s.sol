// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {Hooks} from "@uniswap/v4-core/src/libraries/Hooks.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {HookMiner} from "v4-periphery/src/utils/HookMiner.sol";

import {LeashHook} from "../src/LeashHook.sol";
import {Backtester} from "../src/lens/Backtester.sol";
import {HoldStrategy} from "../src/strategies/HoldStrategy.sol";
import {TrailingRangeStrategy} from "../src/strategies/TrailingRangeStrategy.sol";

/// @notice Deploys the hook at a mined address, the backtester, and both reference strategies.
/// @dev Requires POOL_MANAGER. Optional PERF_FEE_BPS (default 1000) for the reference strategies.
/// The broadcaster becomes the author of the reference strategies.
contract Deploy is Script {
    function run() external {
        IPoolManager poolManager = IPoolManager(vm.envAddress("POOL_MANAGER"));
        uint16 perfFeeBps = uint16(vm.envOr("PERF_FEE_BPS", uint256(1_000)));

        uint160 flags = uint160(Hooks.AFTER_INITIALIZE_FLAG | Hooks.AFTER_SWAP_FLAG);
        bytes memory args = abi.encode(poolManager);
        (address expected, bytes32 salt) = HookMiner.find(CREATE2_FACTORY, flags, type(LeashHook).creationCode, args);

        vm.startBroadcast();
        LeashHook hook = new LeashHook{salt: salt}(poolManager);
        require(address(hook) == expected, "hook address mismatch");
        Backtester backtester = new Backtester(hook);
        HoldStrategy hold = new HoldStrategy();
        TrailingRangeStrategy trailing = new TrailingRangeStrategy();
        hook.registerStrategy(hold, 0);
        hook.registerStrategy(trailing, perfFeeBps);
        vm.stopBroadcast();

        console2.log("LeashHook            ", address(hook));
        console2.log("Backtester           ", address(backtester));
        console2.log("HoldStrategy         ", address(hold));
        console2.log("TrailingRangeStrategy", address(trailing));
    }
}
