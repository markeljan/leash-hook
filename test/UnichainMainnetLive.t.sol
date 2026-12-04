// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {stdJson} from "forge-std/StdJson.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {IV4Quoter} from "v4-periphery/src/interfaces/IV4Quoter.sol";

import {LeashHook} from "../src/LeashHook.sol";
import {Backtester} from "../src/lens/Backtester.sol";
import {IStrategy} from "../src/interfaces/IStrategy.sol";
import {Guardrails} from "../src/types/LeashTypes.sol";
import {DemoPoolRouter} from "../script/DemoPoolRouter.sol";
import {DemoToken} from "../script/DemoToken.sol";

/// @notice Live Unichain Mainnet (chainId 130) verification fork test against deployed contracts.
/// Reads live addresses dynamically from `deployments/130.json` once deployed & seeded.
/// Skips gracefully in offline/CI runs or before `deployments/130.json` exists; execute live with:
/// `RUN_UNICHAIN_MAINNET_FORK=true forge test --match-contract UnichainMainnetLive -vv`
contract UnichainMainnetLive is Test {
    using PoolIdLibrary for PoolKey;
    using StateLibrary for IPoolManager;
    using stdJson for string;

    string internal constant MANIFEST_PATH = "deployments/130.json";
    address internal constant CANONICAL_POOL_MANAGER = 0x1F98400000000000000000000000000000000004;
    address internal constant V4_QUOTER = 0xF885781cB68A0BE66AA2AC7eDa5Fe72Bde7dA907;

    bool internal manifestReady;
    LeashHook internal liveHook;
    Backtester internal liveBacktester;
    DemoPoolRouter internal liveRouter;
    IPoolManager internal livePoolManager;
    address internal holdStrategy;
    address internal trailingStrategy;
    address internal volatilityStrategy;
    address internal token0Addr;
    address internal token1Addr;
    PoolKey internal liveKey;
    PoolId internal livePoolId;

    modifier onlyLiveMainnetFork() {
        if (!vm.envOr("RUN_UNICHAIN_MAINNET_FORK", false) || !manifestReady) {
            vm.skip(true);
        }
        _;
    }

    function setUp() public {
        if (!vm.envOr("RUN_UNICHAIN_MAINNET_FORK", false)) return;
        if (!vm.exists(MANIFEST_PATH)) return;

        string memory manifest = vm.readFile(MANIFEST_PATH);
        if (!manifest.keyExists(".deployed") || !manifest.readBool(".deployed")) return;
        if (!manifest.keyExists(".demoPool.poolId")) return;

        string memory rpcUrl = vm.envOr("UNICHAIN_MAINNET_RPC_URL", string("https://mainnet.unichain.org"));
        vm.createSelectFork(rpcUrl);
        assertEq(block.chainid, 130, "fork must be Unichain Mainnet (130)");

        address pm = manifest.readAddress(".poolManager");
        assertEq(pm, CANONICAL_POOL_MANAGER, "manifest poolManager must match canonical 130 PoolManager");

        address hookAddr = manifest.readAddress(".leashHook");
        address routerAddr = manifest.readAddress(".swapRouter");
        livePoolManager = IPoolManager(pm);
        liveHook = LeashHook(payable(hookAddr));
        liveBacktester = Backtester(manifest.readAddress(".backtester"));
        liveRouter = DemoPoolRouter(routerAddr);
        holdStrategy = manifest.readAddress(".strategies.hold");
        trailingStrategy = manifest.readAddress(".strategies.trailing");
        volatilityStrategy = manifest.readAddress(".strategies.volatility");
        token0Addr = manifest.readAddress(".demoPool.currency0");
        token1Addr = manifest.readAddress(".demoPool.currency1");

        uint256 feeRaw = manifest.readUint(".demoPool.fee");
        int256 spacingRaw = manifest.readInt(".demoPool.tickSpacing");
        // casting to 'uint24'/'int24' is safe for validated Uniswap v4 pool manifest params
        // forge-lint: disable-next-line(unsafe-typecast)
        uint24 fee = uint24(feeRaw);
        // forge-lint: disable-next-line(unsafe-typecast)
        int24 spacing = int24(spacingRaw);

        liveKey = PoolKey({
            currency0: Currency.wrap(token0Addr),
            currency1: Currency.wrap(token1Addr),
            fee: fee,
            tickSpacing: spacing,
            hooks: IHooks(hookAddr)
        });
        livePoolId = liveKey.toId();
        assertEq(PoolId.unwrap(livePoolId), manifest.readBytes32(".demoPool.poolId"), "poolKey must match live poolId");
        manifestReady = true;
    }

    function test_liveMainnetFork_canonicalV4QuoterQuotesLivePool() public onlyLiveMainnetFork {
        (uint256 out0For1, uint256 gas0For1) = IV4Quoter(V4_QUOTER)
            .quoteExactInputSingle(
                IV4Quoter.QuoteExactSingleParams({
                    poolKey: liveKey, zeroForOne: true, exactAmount: 1 ether, hookData: ""
                })
            );
        (uint256 out1For0, uint256 gas1For0) = IV4Quoter(V4_QUOTER)
            .quoteExactInputSingle(
                IV4Quoter.QuoteExactSingleParams({
                    poolKey: liveKey, zeroForOne: false, exactAmount: 1 ether, hookData: ""
                })
            );

        assertGt(out0For1, 0, "canonical V4Quoter 0->1 quote failed on live 130 pool");
        assertGt(gas0For1, 0);
        assertGt(out1For0, 0, "canonical V4Quoter 1->0 quote failed on live 130 pool");
        assertGt(gas1For0, 0);

        emit log_named_decimal_uint("Live 130 V4Quoter 1 LUSD -> LETH", out0For1, 18);
        emit log_named_uint("Live 130 V4Quoter gasEstimate (0->1)", gas0For1);
        emit log_named_decimal_uint("Live 130 V4Quoter 1 LETH -> LUSD", out1For0, 18);
        emit log_named_uint("Live 130 V4Quoter gasEstimate (1->0)", gas1For0);
    }

    function test_liveMainnetFork_backtesterAndLivePositionsIntact() public onlyLiveMainnetFork {
        uint16 obsCount = liveHook.observationCount(livePoolId);
        (int24 twap, bool hasTwap) = liveHook.twapTick(livePoolId);
        uint256 autoQueueLen = liveHook.autoQueueLength(livePoolId);

        assertGe(obsCount, 7, "live telemetry history present");
        assertTrue(hasTwap, "live closed-block TWAP available");
        assertGe(autoQueueLen, 2, "live auto-rebalance queue populated");

        IStrategy[] memory candidates = new IStrategy[](3);
        candidates[0] = IStrategy(holdStrategy);
        candidates[1] = IStrategy(trailingStrategy);
        candidates[2] = IStrategy(volatilityStrategy);

        Guardrails memory rails = Guardrails({
            minWidth: 120, maxWidth: 600, maxDrift: 600, maxMovesPerDay: 4, minDeployedBps: 5_000, maxTwapDeviation: 400
        });
        Backtester.Scorecard[] memory cards = liveBacktester.compare(livePoolId, candidates, rails, -120, 120, 512);

        assertEq(cards.length, 3);
        assertEq(cards[0].replay.strategyValue, cards[0].replay.benchmarkValue, "Hold matches benchmark");
        assertGe(cards[1].replay.strategyValue, cards[1].replay.benchmarkValue, "Trailing >= benchmark");
        assertGe(cards[2].replay.strategyValue, cards[2].replay.benchmarkValue, "Volatility >= benchmark");
        assertGt(cards[1].replay.moves, 0, "Trailing rebalanced in replay");
        assertGt(cards[2].replay.moves, 0, "Volatility rebalanced in replay");

        // Verify live Positions #1 (Hold), #2 (Trailing), and #3 (Volatility).
        LeashHook.Position memory p1 = liveHook.getPosition(1);
        LeashHook.Position memory p2 = liveHook.getPosition(2);
        LeashHook.Position memory p3 = liveHook.getPosition(3);

        assertTrue(p1.owner != address(0) && p1.liquidity > 0, "Position #1 open");
        assertEq(p1.tickLower, -120);
        assertEq(p1.tickUpper, 120);
        assertFalse(liveHook.isAutoRebalance(1));

        assertTrue(p2.owner != address(0) && p2.liquidity > 0, "Position #2 open");
        assertTrue(liveHook.isAutoRebalance(2), "Position #2 auto-rebalance enabled");
        assertTrue(p2.tickLower != -120 || p2.tickUpper != 120, "Position #2 auto-rebalanced on live 130");

        assertTrue(p3.owner != address(0) && p3.liquidity > 0, "Position #3 open");
        assertTrue(liveHook.isAutoRebalance(3), "Position #3 auto-rebalance enabled");
        assertTrue(p3.tickLower != -120 || p3.tickUpper != 120, "Position #3 auto-rebalanced on live 130");

        (uint256 p2Actual, uint256 p2Bench) = liveHook.performance(2);
        (uint256 p3Actual, uint256 p3Bench) = liveHook.performance(3);
        assertGt(p2Actual, 0);
        assertGt(p3Actual, 0);

        emit log_named_uint("Live 130 observations", obsCount);
        emit log_named_int("Live 130 closed-block TWAP tick", twap);
        emit log_named_uint("Live 130 auto-rebalance queue length", autoQueueLen);
        emit log_named_decimal_uint("Live 130 Backtester Hold value", cards[0].replay.strategyValue, 18);
        emit log_named_decimal_uint("Live 130 Backtester Trailing value", cards[1].replay.strategyValue, 18);
        emit log_named_decimal_uint("Live 130 Backtester Volatility value", cards[2].replay.strategyValue, 18);
        emit log_named_int("Live 130 Pos #2 tickLower", p2.tickLower);
        emit log_named_int("Live 130 Pos #2 tickUpper", p2.tickUpper);
        emit log_named_decimal_uint("Live 130 Pos #2 actual (TWAP token1)", p2Actual, 18);
        emit log_named_decimal_uint("Live 130 Pos #2 bench (TWAP token1)", p2Bench, 18);
        emit log_named_int("Live 130 Pos #3 tickLower", p3.tickLower);
        emit log_named_int("Live 130 Pos #3 tickUpper", p3.tickUpper);
        emit log_named_decimal_uint("Live 130 Pos #3 actual (TWAP token1)", p3Actual, 18);
        emit log_named_decimal_uint("Live 130 Pos #3 bench (TWAP token1)", p3Bench, 18);
    }

    function test_liveMainnetFork_freshUserDepositSwapAndWithdraw() public onlyLiveMainnetFork {
        address user = makeAddr("liveMainnetForkUser");
        DemoToken token0 = DemoToken(token0Addr);
        DemoToken token1 = DemoToken(token1Addr);

        token0.mint(user, 500 ether);
        token1.mint(user, 500 ether);

        (, int24 curTick,,) = livePoolManager.getSlot0(livePoolId);
        int24 base = _floor(curTick, liveKey.tickSpacing);
        int24 lower = base - 120;
        int24 upper = base + 120;

        Guardrails memory rails = Guardrails({
            minWidth: 120, maxWidth: 600, maxDrift: 600, maxMovesPerDay: 4, minDeployedBps: 5_000, maxTwapDeviation: 400
        });

        vm.startPrank(user);
        token0.approve(address(liveHook), type(uint256).max);
        token1.approve(address(liveHook), type(uint256).max);
        token0.approve(address(liveRouter), type(uint256).max);
        token1.approve(address(liveRouter), type(uint256).max);

        uint256 posId =
            liveHook.deposit(liveKey, IStrategy(trailingStrategy), rails, lower, upper, 10 ether, 10 ether, true);
        LeashHook.Position memory pos = liveHook.getPosition(posId);
        assertEq(pos.owner, user);
        assertGt(pos.liquidity, 0);
        assertEq(pos.benchLiquidity, pos.liquidity + 1);
        assertTrue(liveHook.isAutoRebalance(posId));

        // Execute an organic swap across a new block via live DemoPoolRouter.
        vm.warp(vm.getBlockTimestamp() + 12);
        liveRouter.swapExactIn(liveKey, true, 5 ether);

        vm.warp(vm.getBlockTimestamp() + 12);
        (uint256 actualVal, uint256 benchVal) = liveHook.performance(posId);
        assertGt(actualVal, 0);
        assertGt(benchVal, 0);

        // Withdraw cleanly and verify full cleanup and token return.
        (uint256 out0, uint256 out1) = liveHook.withdraw(posId);
        vm.stopPrank();

        assertGt(out0 + out1, 0, "fresh user received withdrawn funds");
        assertEq(liveHook.getPosition(posId).owner, address(0), "position deleted");
        assertFalse(liveHook.isAutoRebalance(posId), "removed from auto-rebalance queue");

        emit log_named_uint("Live 130 fresh user position ID", posId);
        emit log_named_decimal_uint("Live 130 fresh user withdrawn LUSD", out0, 18);
        emit log_named_decimal_uint("Live 130 fresh user withdrawn LETH", out1, 18);
    }

    function _floor(int24 tick, int24 spacing) private pure returns (int24) {
        int24 q = tick / spacing;
        if (tick % spacing < 0) q -= 1;
        return q * spacing;
    }
}
