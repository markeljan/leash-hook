// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

/// @title Telemetry
/// @notice Fixed-size ring buffer of pool observations, one storage slot each.
/// @dev At most one observation is kept per block timestamp. A later swap in the
/// same second overwrites the earlier one, so each entry is the end-of-block state.
library Telemetry {
    uint16 internal constant CARDINALITY = 512;

    /// @dev Packs into one slot: 32 + 24 + 96 + 96 = 248 bits.
    /// Fee growth is the pool's global feeGrowthX128 shifted right by 64 and truncated
    /// to 96 bits. Differences are taken modulo 2^96, which is exact as long as less
    /// than 2^32 token units of fees accrue per unit of liquidity between two entries.
    struct Observation {
        uint32 timestamp;
        int24 tick;
        uint96 feeGrowth0X64;
        uint96 feeGrowth1X64;
    }

    struct Buffer {
        /// Index of the newest observation.
        uint16 head;
        /// Number of populated entries, capped at CARDINALITY.
        uint16 count;
        Observation[512] ring;
    }

    function write(Buffer storage self, uint32 timestamp, int24 tick, uint256 feeGrowth0X128, uint256 feeGrowth1X128)
        internal
    {
        uint16 head = self.head;
        uint16 count = self.count;
        Observation memory o = Observation({
            timestamp: timestamp,
            tick: tick,
            feeGrowth0X64: uint96(feeGrowth0X128 >> 64),
            feeGrowth1X64: uint96(feeGrowth1X128 >> 64)
        });

        if (count != 0) {
            if (self.ring[head].timestamp == timestamp) {
                self.ring[head] = o;
                return;
            }
            head = (head + 1) % CARDINALITY;
            self.head = head;
        }
        self.ring[head] = o;
        if (count < CARDINALITY) self.count = count + 1;
    }

    /// @notice The most recent `n` observations, oldest first. Returns fewer if fewer exist.
    function last(Buffer storage self, uint16 n) internal view returns (Observation[] memory out) {
        uint16 count = self.count;
        if (n > count) n = count;
        out = new Observation[](n);
        uint256 head = self.head;
        for (uint256 i; i < n; ++i) {
            out[n - 1 - i] = self.ring[(head + CARDINALITY - i) % CARDINALITY];
        }
    }

    /// @notice Fee growth per unit of liquidity between two observations, in X64.
    function feeDelta(Observation memory from, Observation memory to) internal pure returns (uint256 d0, uint256 d1) {
        unchecked {
            d0 = uint96(to.feeGrowth0X64 - from.feeGrowth0X64);
            d1 = uint96(to.feeGrowth1X64 - from.feeGrowth1X64);
        }
    }
}
