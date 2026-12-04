// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {stdJson} from "forge-std/StdJson.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";

import {LeashHook} from "../src/LeashHook.sol";
import {IStrategy} from "../src/interfaces/IStrategy.sol";
import {Guardrails} from "../src/types/LeashTypes.sol";
import {DemoToken} from "./DemoToken.sol";
import {DemoPoolRouter} from "./DemoPoolRouter.sol";

/// @notice Seeds a live demo pool on the deployed LeashHook, opens three strategy positions
/// (Hold, TrailingRange with keeperless auto-rebalance, and VolatilityWidth with keeperless
/// auto-rebalance), runs a short multi-block swap sequence (use `--slow`), and updates
/// `deployments/<chainId>.json`.
contract SeedDemoPool is Script {
    using PoolIdLibrary for PoolKey;
    using stdJson for string;

    uint160 internal constant SQRT_PRICE_1_1 = 79228162514264337593543950336;
    uint24 internal constant POOL_FEE = 3000;
    int24 internal constant TICK_SPACING = 60;
    int24 internal constant LOWER = -120;
    int24 internal constant UPPER = 120;

    struct SeedResult {
        IPoolManager poolManager;
        DemoPoolRouter router;
        LeashHook hook;
        address backtester;
        IStrategy hold;
        IStrategy trailing;
        IStrategy volatility;
        PoolId poolId;
        DemoToken token0;
        DemoToken token1;
    }

    function run() external {
        string memory path = string.concat("deployments/", vm.toString(block.chainid), ".json");
        string memory manifest = vm.readFile(path);

        SeedResult memory res;
        res.poolManager = IPoolManager(manifest.readAddress(".poolManager"));
        res.hook = LeashHook(payable(manifest.readAddress(".leashHook")));
        res.backtester = manifest.readAddress(".backtester");
        res.hold = IStrategy(manifest.readAddress(".strategies.hold"));
        res.trailing = IStrategy(manifest.readAddress(".strategies.trailing"));
        res.volatility = IStrategy(manifest.readAddress(".strategies.volatility"));

        vm.startBroadcast();
        (, address broadcaster,) = vm.readCallers();
        DemoToken tokenA = new DemoToken("Leash USD", "LUSD", 18);
        DemoToken tokenB = new DemoToken("Leash ETH", "LETH", 18);
        (res.token0, res.token1) = address(tokenA) < address(tokenB) ? (tokenA, tokenB) : (tokenB, tokenA);
        res.router = new DemoPoolRouter(res.poolManager);

        PoolKey memory key = PoolKey({
            currency0: Currency.wrap(address(res.token0)),
            currency1: Currency.wrap(address(res.token1)),
            fee: POOL_FEE,
            tickSpacing: TICK_SPACING,
            hooks: IHooks(address(res.hook))
        });
        res.poolManager.initialize(key, SQRT_PRICE_1_1);

        res.token0.mint(broadcaster, 5_000_000 ether);
        res.token1.mint(broadcaster, 5_000_000 ether);
        res.token0.approve(address(res.router), type(uint256).max);
        res.token1.approve(address(res.router), type(uint256).max);
        res.token0.approve(address(res.hook), type(uint256).max);
        res.token1.approve(address(res.hook), type(uint256).max);

        // Deep background liquidity so swaps move price smoothly and accrue realistic fees.
        res.router.addLiquidity(key, -6000, 6000, 1_000_000 ether);

        Guardrails memory rails = Guardrails({
            minWidth: 120, maxWidth: 600, maxDrift: 600, maxMovesPerDay: 4, minDeployedBps: 5_000, maxTwapDeviation: 400
        });

        uint256 holdId = res.hook.deposit(key, res.hold, rails, LOWER, UPPER, 10 ether, 10 ether, false);
        uint256 trailingId = res.hook.deposit(key, res.trailing, rails, LOWER, UPPER, 10 ether, 10 ether, true);
        uint256 volatilityId = res.hook.deposit(key, res.volatility, rails, LOWER, UPPER, 10 ether, 10 ether, true);

        // Multi-step choppy sequence: with `--slow`, each swap mines a new block so telemetry fills
        // and keeperless `_afterSwap` auto-rebalances the opted-in positions automatically on block 2.
        // Explicit gas stipend prevents local single-timestamp simulation from underestimating
        // live multi-block keeperless auto-rebalance gas (~585k–710k).
        res.router.swapToTick{gas: 1_500_000}(key, 310, 500_000 ether);
        res.router.swapToTick{gas: 1_500_000}(key, 320, 500_000 ether);
        res.router.swapToTick{gas: 1_500_000}(key, 130, 500_000 ether);
        res.router.swapToTick{gas: 1_500_000}(key, 310, 500_000 ether);
        res.router.swapToTick{gas: 1_500_000}(key, 130, 500_000 ether);
        res.router.swapToTick{gas: 1_500_000}(key, 310, 500_000 ether);
        vm.stopBroadcast();

        res.poolId = key.toId();
        console2.log("DemoPoolRouter", address(res.router));
        console2.log("Token0        ", address(res.token0), res.token0.symbol());
        console2.log("Token1        ", address(res.token1), res.token1.symbol());
        console2.log("PoolId        ");
        console2.logBytes32(PoolId.unwrap(res.poolId));
        console2.log("Position IDs  ", holdId, trailingId, volatilityId);

        if (vm.envOr("WRITE_MANIFEST", true)) {
            _writeFullManifest(path, res);
        }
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

    function _writeFullManifest(string memory path, SeedResult memory res) internal {
        (string memory network, string memory rpcUrl, string memory explorerUrl) = _networkMeta();

        string memory stratKey = "strategies";
        vm.serializeAddress(stratKey, "hold", address(res.hold));
        vm.serializeAddress(stratKey, "trailing", address(res.trailing));
        string memory stratJson = vm.serializeAddress(stratKey, "volatility", address(res.volatility));

        string memory poolKeyJson = "demoPool";
        vm.serializeBytes32(poolKeyJson, "poolId", PoolId.unwrap(res.poolId));
        vm.serializeAddress(poolKeyJson, "currency0", address(res.token0));
        vm.serializeAddress(poolKeyJson, "currency1", address(res.token1));
        vm.serializeString(poolKeyJson, "token0Symbol", res.token0.symbol());
        vm.serializeString(poolKeyJson, "token1Symbol", res.token1.symbol());
        vm.serializeUint(poolKeyJson, "fee", POOL_FEE);
        vm.serializeInt(poolKeyJson, "tickSpacing", TICK_SPACING);
        string memory demoPoolJson = vm.serializeAddress(poolKeyJson, "hooks", address(res.hook));

        string memory rootKey = "root";
        vm.serializeUint(rootKey, "chainId", block.chainid);
        vm.serializeString(rootKey, "network", network);
        vm.serializeBool(rootKey, "deployed", true);
        vm.serializeString(rootKey, "rpcUrl", rpcUrl);
        vm.serializeString(rootKey, "explorerUrl", explorerUrl);
        vm.serializeAddress(rootKey, "poolManager", address(res.poolManager));
        vm.serializeAddress(rootKey, "swapRouter", address(res.router));
        vm.serializeAddress(rootKey, "leashHook", address(res.hook));
        vm.serializeAddress(rootKey, "backtester", res.backtester);
        vm.serializeString(rootKey, "strategies", stratJson);
        string memory finalJson = vm.serializeString(rootKey, "demoPool", demoPoolJson);

        vm.writeJson(finalJson, path);
        console2.log("Updated manifest", path);
    }
}
