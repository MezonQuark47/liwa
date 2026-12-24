// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

/// @notice Base64 for whole files. It looks up two letters at a time, so that a picture of 70 KB can be read within the
/// gas a node gives to a question.
library Base64Pairs {
    function encode(bytes memory data) internal pure returns (string memory text) {
        uint256 length = data.length;
        // Every pair of letters, sixteen to a word. The last word is there because an entry is read as the start of a word.
        bytes memory pairs = new bytes(8224);
        // Whole groups are written, so there is room for the letters after the end.
        text = new string((length + 11) / 12 * 16 + 32);
        assembly ("memory-safe") {
            let table := add(pairs, 32)
            let letters := "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef"
            let row := table
            for { let i := 0 } lt(i, 64) { i := add(i, 1) } {
                if eq(i, 32) { letters := "ghijklmnopqrstuvwxyz0123456789+/" }
                let first := mul(byte(and(i, 31), letters), 0x0100010001000100010001000100010001000100010001000100010001000100)
                mstore(row, or(first, 0x004100420043004400450046004700480049004a004b004c004d004e004f0050))
                mstore(add(row, 32), or(first, 0x005100520053005400550056005700580059005a006100620063006400650066))
                mstore(add(row, 64), or(first, 0x006700680069006a006b006c006d006e006f0070007100720073007400750076))
                mstore(add(row, 96), or(first, 0x007700780079007a0030003100320033003400350036003700380039002b002f))
                row := add(row, 128)
            }

            let to := add(text, 32)
            let from := add(data, 32)
            let end := add(from, length)
            // What lies behind the file must not leak into its last letters.
            let behind := mload(end)
            mstore(end, 0)
            for {} lt(from, end) { from := add(from, 12) } {
                let word := mload(from)
                mstore(to, mload(add(table, and(shr(243, word), 0x1ffe))))
                mstore(add(to, 2), mload(add(table, and(shr(231, word), 0x1ffe))))
                mstore(add(to, 4), mload(add(table, and(shr(219, word), 0x1ffe))))
                mstore(add(to, 6), mload(add(table, and(shr(207, word), 0x1ffe))))
                mstore(add(to, 8), mload(add(table, and(shr(195, word), 0x1ffe))))
                mstore(add(to, 10), mload(add(table, and(shr(183, word), 0x1ffe))))
                mstore(add(to, 12), mload(add(table, and(shr(171, word), 0x1ffe))))
                mstore(add(to, 14), mload(add(table, and(shr(159, word), 0x1ffe))))
                to := add(to, 16)
            }
            mstore(end, behind)

            let size := mul(4, div(add(length, 2), 3))
            mstore(text, size)
            end := add(add(text, 32), size)
            switch mod(length, 3)
            case 1 { mstore8(sub(end, 1), 0x3d) mstore8(sub(end, 2), 0x3d) }
            case 2 { mstore8(sub(end, 1), 0x3d) }
        }
    }
}
