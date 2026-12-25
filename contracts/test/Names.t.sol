// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test} from "forge-std/Test.sol";
import {Names} from "../src/Names.sol";

contract NamesTest is Test {
    Names names = new Names();
    address sara = makeAddr("sara");
    address omar = makeAddr("omar");

    function test_TakeAName() public {
        vm.expectEmit(address(names));
        emit Names.Named(sara, "Sara Al Hosani", "I paint the sea", "https://example.org", address(7), 3);
        vm.prank(sara);
        names.introduce("Sara Al Hosani", "I paint the sea", "https://example.org", address(7), 3);
        assertEq(names.nameOf(sara), "Sara Al Hosani");
        assertEq(names.holderOf("sara-al-hosani"), sara);
        assertEq(names.holderOf("omar"), address(0));
    }

    function test_NamesThatReadAlikeAreTaken() public {
        _name(sara, "Liwa");
        string[6] memory alike = ["LIWA", "Llwa", "l1wa", "li wa", "l.i.w.a", "IIWA"];
        for (uint256 i; i < alike.length; ++i) {
            vm.prank(omar);
            vm.expectRevert(Names.NameTaken.selector);
            names.introduce(alike[i], "", "", address(0), 0);
        }
        _name(omar, "Liwan");
        // The holder may write it in another way.
        _name(sara, "LIWA");
        assertEq(names.nameOf(sara), "LIWA");
    }

    function test_ANameCanBeGivenBack() public {
        _name(sara, "Liwa");
        _name(sara, "Dalma");
        _name(omar, "Liwa");
        assertEq(names.holderOf("liwa"), omar);
        _name(sara, "");
        assertEq(names.nameOf(sara), "");
        assertEq(names.holderOf("dalma"), address(0));
        // Words without a name are fine too.
        vm.prank(sara);
        names.introduce("", "Only looking", "", address(0), 0);
    }

    function test_ArabicNames() public {
        _name(sara, unicode"سارة الحوسني");
        assertEq(names.holderOf(unicode"ساره الحوسنى"), sara, "endings that look alike");
        _name(omar, unicode"أحمد");
        assertEq(names.holderOf(unicode"احمد"), omar, "every alef is the same");
        _bad(unicode"ليـوا"); // stretched
        _bad(unicode"لِيوا"); // with a vowel sign
        _bad(unicode"ليوا۱"); // a digit that is not a letter
    }

    function test_OneNameOneAlphabet() public {
        _bad(unicode"Daااah"); // reads like Dallah
        _bad(unicode"ليو1"); // reads like Liwa in Arabic
        _bad(unicode"Sara سارة");
    }

    function test_BadNames() public {
        string[14] memory bad = [
            "a", " sara", "sara ", "sara  h", "sara-.h", "-", "sara@", "sara_h", "sa/ra", "0x12ab", "0Xab", unicode"sаra", unicode"é", "abcdefghijklmnopqrstuvwxyzabcde"
        ];
        for (uint256 i; i < bad.length; ++i) {
            _bad(bad[i]);
        }
        _bad(string(bytes(hex"6162d8"))); // cut off in the middle of a letter
        _name(sara, "Oxana");
        _name(omar, "Omar O'Neil");
    }

    function test_WordsHaveALimit() public {
        string memory long = new string(601);
        vm.expectRevert(Names.TooLong.selector);
        names.introduce("Liwa", long, "", address(0), 0);
        vm.expectRevert(Names.TooLong.selector);
        names.introduce("Liwa", "", long, address(0), 0);
    }

    /// The key of a key is itself, so a name can always be found by what it was reduced to.
    function testFuzz_KeysAreStable(uint256 luck, uint8 length) public view {
        bytes memory letters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ23456789";
        bytes memory name = new bytes(bound(length, 2, 30));
        for (uint256 i; i < name.length; ++i) {
            luck = uint256(keccak256(abi.encode(luck)));
            name[i] = letters[luck % letters.length];
        }
        string memory key = names.keyOf(string(name));
        assertEq(names.keyOf(key), key);
        assertEq(bytes(key).length, name.length);
    }

    function _name(address who, string memory name) private {
        vm.prank(who);
        names.introduce(name, "", "", address(0), 0);
    }

    function _bad(string memory name) private {
        vm.expectRevert(Names.BadName.selector);
        names.introduce(name, "", "", address(0), 0);
    }
}
