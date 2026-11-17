// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Test} from "forge-std/Test.sol";
import {GuardrailsLib} from "../src/libraries/GuardrailsLib.sol";
import {Guardrails} from "../src/types/LeashTypes.sol";

contract GuardrailsLibTest is Test {
    int24 internal constant SPACING = 60;

    function _rails() internal pure returns (Guardrails memory) {
        return Guardrails({minWidth: 120, maxWidth: 600, maxDrift: 300, maxMovesPerDay: 2, minDeployedBps: 5_000});
    }

    function test_valid() public pure {
        Guardrails memory g = _rails();
        assertTrue(GuardrailsLib.valid(g, SPACING));
        g.minWidth = 30;
        assertFalse(GuardrailsLib.valid(g, SPACING), "narrower than one tick spacing");
        g = _rails();
        g.maxWidth = 60;
        assertFalse(GuardrailsLib.valid(g, SPACING), "min above max");
        g = _rails();
        g.maxDrift = -1;
        assertFalse(GuardrailsLib.valid(g, SPACING));
        g = _rails();
        g.minDeployedBps = 10_001;
        assertFalse(GuardrailsLib.valid(g, SPACING));
    }

    function test_deployedEnough() public pure {
        Guardrails memory g = _rails();
        assertTrue(GuardrailsLib.deployedEnough(g, 50, 50), "exactly half");
        assertFalse(GuardrailsLib.deployedEnough(g, 49, 51));
        assertTrue(GuardrailsLib.deployedEnough(g, 1, 0));
        g.minDeployedBps = 0;
        assertTrue(GuardrailsLib.deployedEnough(g, 0, 100), "check disabled");
    }

    function test_allows_boundaries() public pure {
        Guardrails memory g = _rails();
        assertTrue(GuardrailsLib.allows(g, SPACING, -120, 120, 180, 420), "drift exactly at the limit");
        assertFalse(GuardrailsLib.allows(g, SPACING, -120, 120, 240, 480), "one spacing too far");
        assertTrue(GuardrailsLib.allows(g, SPACING, -120, 120, -60, 60), "narrowing to min width");
        assertFalse(GuardrailsLib.allows(g, SPACING, -120, 120, 0, 60), "below min width");
        assertFalse(GuardrailsLib.allows(g, SPACING, -120, 120, -360, 300), "above max width");
        assertFalse(GuardrailsLib.allows(g, SPACING, -120, 120, 120, -120), "inverted");
        assertFalse(GuardrailsLib.allows(g, SPACING, -120, 120, -100, 100), "off grid");
    }

    function test_rate_resetsEachDay() public pure {
        Guardrails memory g = _rails();
        (bool ok, uint32 day, uint16 moves) = GuardrailsLib.rate(g, 0, 0, 10 days);
        assertTrue(ok);
        assertEq(day, 10);
        assertEq(moves, 1);
        (ok,, moves) = GuardrailsLib.rate(g, day, 1, 10 days + 1 hours);
        assertTrue(ok);
        assertEq(moves, 2);
        (ok,,) = GuardrailsLib.rate(g, day, 2, 10 days + 2 hours);
        assertFalse(ok);
        (ok,, moves) = GuardrailsLib.rate(g, day, 2, 11 days);
        assertTrue(ok);
        assertEq(moves, 1);
    }

    /// @dev Any accepted move respects every limit.
    function testFuzz_allows_impliesLimits(int24 oldLower, int24 newLower, uint8 oldWidth, uint8 newWidth) public pure {
        Guardrails memory g = _rails();
        oldLower = int24(bound(oldLower, -5000, 5000)) * SPACING;
        newLower = int24(bound(newLower, -5000, 5000)) * SPACING;
        int24 oldUpper = oldLower + int24(uint24(bound(oldWidth, 1, 20))) * SPACING;
        int24 newUpper = newLower + int24(uint24(bound(newWidth, 1, 20))) * SPACING;

        if (GuardrailsLib.allows(g, SPACING, oldLower, oldUpper, newLower, newUpper)) {
            int24 width = newUpper - newLower;
            assertGe(width, g.minWidth);
            assertLe(width, g.maxWidth);
            int256 drift2 = (int256(newLower) + newUpper) - (int256(oldLower) + oldUpper);
            assertLe(drift2 < 0 ? -drift2 : drift2, 2 * int256(g.maxDrift));
        }
    }
}
