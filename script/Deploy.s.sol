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
import {VolatilityWidthStrategy} from "../src/strategies/VolatilityWidthStrategy.sol";

/// @notice Deploys LeashHook at a mined CREATE2 address, Backtester, and all three reference
/// strategies, registers them, and writes `deployments/<chainId>.json`.
/// @dev Defaults to canonical Uniswap v4 PoolManager on Unichain Mainnet (130) and Unichain Sepolia (1301);
/// requires POOL_MANAGER env var on other chains (e.g. local Anvil).
/// Optional PERF_FEE_BPS (default 1000 = 10%) for TrailingRangeStrategy and VolatilityWidthStrategy.
contract Deploy is Script {
    address internal constant UNICHAIN_MAINNET_POOL_MANAGER = 0x1F98400000000000000000000000000000000004;
    address internal constant UNICHAIN_SEPOLIA_POOL_MANAGER = 0x00B036B58a818B1BC34d502D3fE730Db729e62AC;

    function run() external {
        address pmAddr = _resolvePoolManager();
        require(pmAddr.code.length > 0, "POOL_MANAGER has no code on this chain");
        IPoolManager poolManager = IPoolManager(pmAddr);
        uint256 perfFeeRaw = vm.envOr("PERF_FEE_BPS", uint256(1_000));
        require(perfFeeRaw <= 2_000, "PERF_FEE_BPS exceeds MAX_PERF_FEE_BPS");
        // casting to 'uint16' is safe because perfFeeRaw <= 2_000
        // forge-lint: disable-next-line(unsafe-typecast)
        uint16 perfFeeBps = uint16(perfFeeRaw);

        uint160 flags = uint160(Hooks.AFTER_INITIALIZE_FLAG | Hooks.AFTER_SWAP_FLAG);
        bytes memory creationCode = vm.getCode("LeashHook.sol:LeashHook");
        bytes memory args = abi.encode(poolManager);
        (address expected, bytes32 salt) = HookMiner.find(CREATE2_FACTORY, flags, creationCode, args);

        vm.startBroadcast();
        // Deploy explicitly through the canonical CREATE2 factory using the exact compiled artifact
        // so dry-runs, broadcasts, and explorer verification derive the identical hook address.
        (bool ok, bytes memory deployed) = CREATE2_FACTORY.call(abi.encodePacked(salt, creationCode, args));
        require(ok && deployed.length == 20, "CREATE2 hook deploy failed");
        LeashHook hook = LeashHook(payable(address(bytes20(deployed))));
        require(address(hook) == expected, "hook address mismatch");
        Backtester backtester = new Backtester(hook);
        HoldStrategy hold = new HoldStrategy();
        TrailingRangeStrategy trailing = new TrailingRangeStrategy();
        VolatilityWidthStrategy volatility = new VolatilityWidthStrategy();
        hook.registerStrategy(hold, 0);
        hook.registerStrategy(trailing, perfFeeBps);
        hook.registerStrategy(volatility, perfFeeBps);
        vm.stopBroadcast();

        console2.log("ChainId                ", block.chainid);
        console2.log("PoolManager            ", address(poolManager));
        console2.log("LeashHook              ", address(hook));
        console2.log("LeashHookSalt          ");
        console2.logBytes32(salt);
        console2.log("Backtester             ", address(backtester));
        console2.log("HoldStrategy           ", address(hold));
        console2.log("TrailingRangeStrategy  ", address(trailing));
        console2.log("VolatilityWidthStrategy", address(volatility));

        if (vm.envOr("WRITE_MANIFEST", true)) {
            _writeManifest(poolManager, hook, backtester, hold, trailing, volatility);
        }
    }

    function _resolvePoolManager() internal view returns (address) {
        if (block.chainid == 130) {
            return vm.envOr("POOL_MANAGER", UNICHAIN_MAINNET_POOL_MANAGER);
        }
        if (block.chainid == 1301) {
            return vm.envOr("POOL_MANAGER", UNICHAIN_SEPOLIA_POOL_MANAGER);
        }
        return vm.envAddress("POOL_MANAGER");
    }

    function _networkMeta()
        internal
        view
        returns (string memory network, string memory rpcUrl, string memory explorerUrl)
    {
        if (block.chainid == 130) {
            return ("unichain", "https://mainnet.unichain.org", "https://uniscan.xyz");
        }
        if (block.chainid == 1301) {
            return ("unichain-sepolia", "https://sepolia.unichain.org", "https://sepolia.uniscan.xyz");
        }
        return ("anvil", "http://127.0.0.1:8545", "");
    }

    function _writeManifest(
        IPoolManager poolManager,
        LeashHook hook,
        Backtester backtester,
        HoldStrategy hold,
        TrailingRangeStrategy trailing,
        VolatilityWidthStrategy volatility
    ) internal {
        (string memory network, string memory rpcUrl, string memory explorerUrl) = _networkMeta();

        string memory stratKey = "strategies";
        vm.serializeAddress(stratKey, "hold", address(hold));
        vm.serializeAddress(stratKey, "trailing", address(trailing));
        string memory stratJson = vm.serializeAddress(stratKey, "volatility", address(volatility));

        string memory rootKey = "root";
        vm.serializeUint(rootKey, "chainId", block.chainid);
        vm.serializeString(rootKey, "network", network);
        vm.serializeBool(rootKey, "deployed", true);
        vm.serializeString(rootKey, "rpcUrl", rpcUrl);
        vm.serializeString(rootKey, "explorerUrl", explorerUrl);
        vm.serializeAddress(rootKey, "poolManager", address(poolManager));
        vm.serializeAddress(rootKey, "swapRouter", address(0));
        vm.serializeAddress(rootKey, "leashHook", address(hook));
        vm.serializeAddress(rootKey, "backtester", address(backtester));
        string memory finalJson = vm.serializeString(rootKey, "strategies", stratJson);

        string memory path = string.concat("deployments/", vm.toString(block.chainid), ".json");
        vm.writeJson(finalJson, path);
        console2.log("Wrote manifest         ", path);
    }
}
