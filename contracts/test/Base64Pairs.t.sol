// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test} from "forge-std/Test.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Base64Pairs} from "../src/Base64Pairs.sol";

contract Base64PairsTest is Test {
    function testFuzz_SaysTheSameAsTheUsualOne(bytes memory data) public pure {
        assertEq(Base64Pairs.encode(data), Base64.encode(data));
    }

    function test_EveryLengthAndEveryLetter() public pure {
        bytes memory all = new bytes(12_288);
        for (uint256 i; i < 4096; ++i) {
            // Three bytes hold two numbers of twelve bits, so this goes through every pair of letters.
            uint256 three = (i << 12) | (4095 - i);
            (all[i * 3], all[i * 3 + 1], all[i * 3 + 2]) = (bytes1(uint8(three >> 16)), bytes1(uint8(three >> 8)), bytes1(uint8(three)));
        }
        assertEq(Base64Pairs.encode(all), Base64.encode(all));
        for (uint256 length; length < 80; ++length) {
            bytes memory some = new bytes(length);
            for (uint256 i; i < length; ++i) some[i] = all[i * 7 + length];
            assertEq(Base64Pairs.encode(some), Base64.encode(some));
        }
    }

    function test_LeavesItsNeighboursAlone() public pure {
        bytes memory before = "before";
        bytes memory data = hex"ffffffffff";
        bytes memory behind = "behind";
        string memory text = Base64Pairs.encode(data);
        bytes memory later = "later";
        assertEq(text, "//////8=");
        assertEq(bytes.concat(before, data, behind, later), bytes.concat("before", hex"ffffffffff", "behind", "later"));
    }
}
