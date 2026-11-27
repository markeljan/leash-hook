// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {StdInvariant} from "forge-std/StdInvariant.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolId} from "@uniswap/v4-core/src/types/PoolId.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {PoolSwapTest} from "@uniswap/v4-core/src/test/PoolSwapTest.sol";
import {MockERC20} from "solmate/src/test/utils/mocks/MockERC20.sol";

import {LeashFixture} from "./utils/LeashFixture.sol";
import {EvilStrategy} from "./mocks/EvilStrategy.sol";
import {RevertingStrategy} from "./mocks/RevertingStrategy.sol";
import {GasGriefStrategy} from "./mocks/GasGriefStrategy.sol";
import {LeashHook} from "../src/LeashHook.sol";
import {IStrategy} from "../src/interfaces/IStrategy.sol";
import {Guardrails} from "../src/types/LeashTypes.sol";
import {GuardrailsLib} from "../src/libraries/GuardrailsLib.sol";

contract LeashHandler is Test {
    using StateLibrary for IPoolManager;

    LeashHook public immutable hook;
    IPoolManager public immutable manager;
    PoolSwapTest public immutable swapRouter;
    PoolKey public key;
    PoolId public immutable poolId;
    address public immutable lp;
    address public immutable author;

    IStrategy[] public strats;
    EvilStrategy public immutable evil;
    uint256[] public openIds;
    mapping(uint256 => bool) public isOpen;
    mapping(uint256 => mapping(uint32 => uint16)) public maxCapOnDay;

    uint256 public pokeCount;
    uint256 public spotTickChangedOnPoke;

    constructor(
        LeashHook _hook,
        IPoolManager _manager,
        PoolSwapTest _swapRouter,
        PoolKey memory _key,
        PoolId _poolId,
        address _lp,
        address _author,
        IStrategy[] memory _strats,
        EvilStrategy _evil
    ) {
        hook = _hook;
        manager = _manager;
        swapRouter = _swapRouter;
        key = _key;
        poolId = _poolId;
        lp = _lp;
        author = _author;
        evil = _evil;
        for (uint256 i; i < _strats.length; ++i) {
            strats.push(_strats[i]);
        }
    }

    function openCount() external view returns (uint256) {
        return openIds.length;
    }

    function deposit(uint256 stratSeed, int24 lowerSeed, uint8 widthSteps, bool autoReb, int24 twapDevSeed) external {
        if (openIds.length >= 8) return;
        IStrategy s = strats[stratSeed % strats.length];
        int24 spacing = 60;
        int24 lower = int24(bound(lowerSeed, -15, 15)) * spacing;
        int24 width = int24(uint24(bound(widthSteps, 2, 10))) * spacing;
        int24 upper = lower + width;
        int24 twapDev = int24(bound(twapDevSeed, 0, 800));
        Guardrails memory rails = Guardrails({
            minWidth: 120,
            maxWidth: 600,
            maxDrift: 360,
            maxMovesPerDay: 3,
            minDeployedBps: 5_000,
            maxTwapDeviation: twapDev
        });

        vm.prank(lp);
        try hook.deposit(key, s, rails, lower, upper, 5 ether, 5 ether, autoReb) returns (uint256 id) {
            openIds.push(id);
            isOpen[id] = true;
            _recordCap(id, rails.maxMovesPerDay);
        } catch {}
    }

    function _recordCap(uint256 id, uint16 cap) internal {
        uint32 day = uint32(block.timestamp / 1 days);
        if (cap > maxCapOnDay[id][day]) maxCapOnDay[id][day] = cap;
    }

    function swap(int24 targetTick, uint32 dt) external {
        dt = uint32(bound(dt, 0, 6 hours));
        skip(dt);
        targetTick = int24(bound(targetTick, -1200, 1200));
        (, int24 currentTick,,) = manager.getSlot0(poolId);
        if (targetTick == currentTick) return;
        bool zeroForOne = targetTick < currentTick;

        swapRouter.swap(
            key,
            SwapParams({
                zeroForOne: zeroForOne,
                amountSpecified: -1e26,
                sqrtPriceLimitX96: TickMath.getSqrtPriceAtTick(targetTick)
            }),
            PoolSwapTest.TestSettings({takeClaims: false, settleUsingBurn: false}),
            ""
        );
    }

    function configureEvil(int24 lo, int24 hi) external {
        evil.set(int24(bound(lo, -6000, 6000)), int24(bound(hi, -6000, 6000)));
    }

    function poke(uint256 idxSeed, uint32 dt) external {
        if (openIds.length == 0) return;
        skip(uint32(bound(dt, 0, 2 hours)));
        uint256 id = openIds[idxSeed % openIds.length];
        (, int24 tickBefore,,) = manager.getSlot0(poolId);
        try hook.poke(id) {
            ++pokeCount;
            (, int24 tickAfter,,) = manager.getSlot0(poolId);
            if (tickAfter != tickBefore) ++spotTickChangedOnPoke;
        } catch {}
    }

    function toggleAuto(uint256 idxSeed, bool enabled) external {
        if (openIds.length == 0) return;
        uint256 id = openIds[idxSeed % openIds.length];
        vm.prank(lp);
        hook.setAutoRebalance(id, enabled);
    }

    function updateGuardrails(uint256 idxSeed, uint16 maxMoves, int24 maxDev) external {
        if (openIds.length == 0) return;
        uint256 id = openIds[idxSeed % openIds.length];
        LeashHook.Position memory p = hook.getPosition(id);
        int24 width = p.tickUpper - p.tickLower;
        Guardrails memory rails = Guardrails({
            minWidth: width > 120 ? int24(120) : width,
            maxWidth: width < 600 ? int24(600) : width,
            maxDrift: 360,
            maxMovesPerDay: uint16(bound(maxMoves, 0, 5)),
            minDeployedBps: 5_000,
            maxTwapDeviation: int24(bound(maxDev, 0, 1000))
        });
        _recordCap(id, p.rails.maxMovesPerDay);
        vm.prank(lp);
        hook.setGuardrails(id, rails);
        _recordCap(id, rails.maxMovesPerDay);
    }

    function migrate(uint256 idxSeed, uint256 stratSeed) external {
        if (openIds.length == 0) return;
        uint256 id = openIds[idxSeed % openIds.length];
        IStrategy nextStrat = strats[stratSeed % strats.length];
        vm.prank(lp);
        try hook.migrate(id, nextStrat) {} catch {}
    }

    function withdraw(uint256 idxSeed) external {
        if (openIds.length == 0) return;
        uint256 idx = idxSeed % openIds.length;
        uint256 id = openIds[idx];
        vm.prank(lp);
        hook.withdraw(id);

        isOpen[id] = false;
        uint256 lastIdx = openIds.length - 1;
        if (idx != lastIdx) openIds[idx] = openIds[lastIdx];
        openIds.pop();
    }

    function claim() external {
        vm.startPrank(author);
        hook.claim(key.currency0);
        hook.claim(key.currency1);
        vm.stopPrank();
    }
}

contract LeashInvariantTest is LeashFixture {
    LeashHandler internal handler;
    EvilStrategy internal evil;
    RevertingStrategy internal boom;
    GasGriefStrategy internal gasBomb;

    function setUp() public override {
        super.setUp();
        evil = new EvilStrategy();
        boom = new RevertingStrategy();
        gasBomb = new GasGriefStrategy(false);
        vm.startPrank(author);
        hook.registerStrategy(evil, 500);
        hook.registerStrategy(boom, 500);
        hook.registerStrategy(gasBomb, 500);
        vm.stopPrank();

        // Give handler LP abundant tokens for repeated random deposits.
        _fund(lp, 10_000 ether);

        IStrategy[] memory strats = new IStrategy[](6);
        strats[0] = hold;
        strats[1] = trailing;
        strats[2] = volatility;
        strats[3] = evil;
        strats[4] = boom;
        strats[5] = gasBomb;

        handler = new LeashHandler(hook, manager, swapRouter, key, poolId, lp, author, strats, evil);
        MockERC20(Currency.unwrap(currency0)).mint(address(handler), 1_000_000_000 ether);
        MockERC20(Currency.unwrap(currency1)).mint(address(handler), 1_000_000_000 ether);
        vm.startPrank(address(handler));
        MockERC20(Currency.unwrap(currency0)).approve(address(swapRouter), type(uint256).max);
        MockERC20(Currency.unwrap(currency1)).approve(address(swapRouter), type(uint256).max);
        vm.stopPrank();
        targetContract(address(handler));
    }

    /// @notice Hook balances always cover all open position idle tokens plus all accrued author fees.
    function invariant_solvency() public view {
        uint256 needed0 = hook.owed(author, currency0);
        uint256 needed1 = hook.owed(author, currency1);

        uint256 n = handler.openCount();
        for (uint256 i; i < n; ++i) {
            uint256 id = handler.openIds(i);
            LeashHook.Position memory p = hook.getPosition(id);
            needed0 += p.idle0;
            needed1 += p.idle1;
        }

        assertGe(MockERC20(Currency.unwrap(currency0)).balanceOf(address(hook)), needed0, "hook insolvent in token0");
        assertGe(MockERC20(Currency.unwrap(currency1)).balanceOf(address(hook)), needed1, "hook insolvent in token1");
    }

    /// @notice Every open position always obeys its LP's width/grid guardrails and daily move limit.
    function invariant_guardrailSovereignty() public view {
        uint256 n = handler.openCount();
        for (uint256 i; i < n; ++i) {
            uint256 id = handler.openIds(i);
            LeashHook.Position memory p = hook.getPosition(id);
            assertEq(p.owner, lp);
            assertTrue(GuardrailsLib.fits(p.rails, 60, p.tickLower, p.tickUpper), "position violates own width/grid");
            if (p.lastMoveDay == uint32(block.timestamp / 1 days)) {
                uint16 allowed = handler.maxCapOnDay(id, p.lastMoveDay);
                if (p.rails.maxMovesPerDay > allowed) allowed = p.rails.maxMovesPerDay;
                assertLe(p.movesToday, allowed, "position exceeded daily move cap");
            }
        }
    }

    /// @notice Auto-rebalance queue contains strictly open opted-in positions with zero duplicates.
    function invariant_autoQueueConsistency() public view {
        uint256 expectedAuto;
        uint256 n = handler.openCount();
        for (uint256 i; i < n; ++i) {
            if (hook.isAutoRebalance(handler.openIds(i))) ++expectedAuto;
        }

        uint256 qLen = hook.autoQueueLength(poolId);
        assertEq(qLen, expectedAuto, "queue length mismatch");
        for (uint256 i; i < qLen; ++i) {
            uint256 id = hook.autoQueueAt(poolId, i);
            assertTrue(handler.isOpen(id), "closed position stuck in autoQueue");
            assertTrue(hook.isAutoRebalance(id), "non-auto position in autoQueue");
            for (uint256 j = i + 1; j < qLen; ++j) {
                assertNotEq(id, hook.autoQueueAt(poolId, j), "duplicate id in autoQueue");
            }
        }
    }

    /// @notice Zero-swap redeploy invariant: strategy pokes never alter the pool's spot tick.
    function invariant_rebalanceNeverMovesSpotPrice() public view {
        assertEq(handler.spotTickChangedOnPoke(), 0, "poke moved pool price");
    }
}
