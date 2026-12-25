// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Collection} from "../src/Collection.sol";
import {Edition} from "../src/Edition.sol";
import {Market} from "../src/Market.sol";
import {Press} from "../src/Press.sol";
import {Picky} from "./Helpers.sol";

contract EditionTest is Test {
    Market market;
    Press press;
    address treasury = makeAddr("treasury");
    address sara = makeAddr("sara");
    address omar = makeAddr("omar");
    address lena = makeAddr("lena");
    uint48 start;

    function setUp() public {
        vm.warp(1_800_000_000);
        start = uint48(block.timestamp);
        market = new Market(address(this), treasury);
        press = new Press(address(market));
        vm.deal(omar, 100 ether);
        vm.deal(lena, 100 ether);
    }

    function test_TakeCopies() public {
        Edition edition = _open(Edition.Terms(0.5 ether, 0, 0, 10, 4));
        assertEq(edition.owner(), sara);
        assertEq(edition.name(), "Dallah");
        vm.expectEmit(address(edition));
        emit Edition.Taken(omar, 1, 3, 1.5 ether);
        _take(edition, omar, 3, 1.5 ether);
        _take(edition, lena, 1, 0.5 ether);
        assertEq(edition.ownerOf(3), omar);
        assertEq(edition.ownerOf(4), lena);
        assertEq(edition.totalSupply(), 4);
        assertEq(edition.taken(omar), 3);
        assertEq(sara.balance, 1.98 ether, "the artist is paid at once");
        assertEq(treasury.balance, 0.02 ether);
        assertEq(address(edition).balance, 0);
        (address artist, uint256 royalty) = edition.royaltyInfo(1, 1 ether);
        assertEq(artist, sara);
        assertEq(royalty, 0.05 ether);
    }

    function test_EveryCopyTellsItsNumber() public {
        Edition edition = _open(Edition.Terms(0, 0, start + 1 days, 0, 0));
        _take(edition, omar, 2, 0);
        string memory json = _decode(edition.tokenURI(2));
        assertEq(vm.parseJsonString(json, ".name"), "Dallah #2");
        assertEq(vm.parseJsonString(json, ".description"), 'Says "drink"');
        assertEq(vm.parseJsonString(json, ".attributes[1].value"), "Dusk");
        assertEq(vm.parseJsonString(json, ".image"), string.concat("data:image/webp;base64,", Base64.encode("a small file")));
        assertEq(vm.parseJsonString(_decode(edition.contractURI()), ".name"), "Dallah");
        vm.expectRevert();
        edition.tokenURI(3);
    }

    function test_LargestPictureCanBeReadInOneQuestion() public {
        bytes[] memory file = new bytes[](3);
        for (uint256 i; i < 3; ++i) {
            file[i] = vm.randomBytes(24_575);
        }
        vm.prank(sara);
        Edition edition = press.open(_work(), file, 0, Edition.Terms(0, 0, 0, 5, 0), Edition.Early(0, 0, 0), "");
        _take(edition, omar, 1, 0);
        uint256 before = gasleft();
        string memory uri = edition.tokenURI(1);
        assertLt(before - gasleft(), 7_500_000);
        assertEq(
            vm.parseJsonString(_decode(uri), ".image"),
            string.concat("data:image/webp;base64,", Base64.encode(bytes.concat(file[0], file[1], file[2])))
        );
    }

    function test_TakeRefusals() public {
        Edition edition = _open(Edition.Terms(1 ether, 0, 0, 25, 22));
        _refused(edition, omar, 1, 0.99 ether, Edition.WrongPrice.selector);
        _refused(edition, omar, 1, 1.01 ether, Edition.WrongPrice.selector);
        _refused(edition, omar, 0, 0, Edition.BadCount.selector);
        _refused(edition, omar, 21, 21 ether, Edition.BadCount.selector);
        _take(edition, omar, 20, 20 ether);
        _refused(edition, omar, 3, 3 ether, Edition.EnoughForOne.selector);
        _refused(edition, lena, 6, 6 ether, Edition.NotEnoughLeft.selector);
        _take(edition, lena, 5, 5 ether);
        _refused(edition, lena, 1, 1 ether, Edition.NotEnoughLeft.selector);
    }

    function test_OpenOnlyInItsTime() public {
        Edition edition = _open(Edition.Terms(1 ether, start + 100, start + 200, 0, 0));
        _refused(edition, omar, 1, 1 ether, Edition.NotYet.selector);
        vm.warp(start + 100);
        _take(edition, omar, 1, 1 ether);
        vm.warp(start + 199);
        _take(edition, omar, 1, 1 ether);
        vm.warp(start + 200);
        _refused(edition, omar, 1, 1 ether, Edition.Over.selector);
    }

    function test_InvitedStartEarly() public {
        bytes memory invited = abi.encodePacked(makeAddr("somebody"), omar);
        vm.prank(sara);
        Edition edition = press.open(
            _work(), _file(), 0, Edition.Terms(1 ether, start + 1000, 0, 10, 4), Edition.Early(0.25 ether, start + 100, 2), invited
        );
        assertTrue(edition.isInvited(omar, 1));
        assertFalse(edition.isInvited(omar, 0));
        assertFalse(edition.isInvited(omar, 2));
        assertFalse(edition.isInvited(omar, type(uint256).max));
        assertFalse(edition.isInvited(address(0), 2));

        _refusedAt(edition, omar, 1, 1, 0.25 ether, Edition.NotYet.selector);
        vm.warp(start + 100);
        _refusedAt(edition, lena, 1, 1, 0.25 ether, Edition.NotYet.selector);
        _refusedAt(edition, omar, 1, 0, 0.25 ether, Edition.NotYet.selector);
        _refusedAt(edition, omar, 1, 1, 1 ether, Edition.WrongPrice.selector);
        vm.prank(omar);
        edition.take{value: 0.5 ether}(2, 1);
        _refusedAt(edition, omar, 1, 1, 0.25 ether, Edition.EnoughForOne.selector);

        // From here on everybody pays the same, and what was taken early counts.
        vm.warp(start + 1000);
        _take(edition, lena, 4, 4 ether);
        _refused(edition, omar, 3, 3 ether, Edition.EnoughForOne.selector);
        _take(edition, omar, 2, 2 ether);
    }

    function test_TermsMustMakeSense() public {
        _badTerms(Edition.Terms(1, 0, 0, 0, 0), "");
        _badTerms(Edition.Terms(1, 0, start, 5, 0), "");
        _badTerms(Edition.Terms(1, start + 20, start + 20, 5, 0), "");
        _badTerms(Edition.Terms(1, start + 20, 0, 5, 0), hex"1234");
        _badTerms(Edition.Terms(1, start, 0, 5, 0), abi.encodePacked(omar));
        _badTerms(Edition.Terms(1, start + 10, 0, 5, 0), abi.encodePacked(omar));
        vm.expectRevert(Edition.RoyaltyTooHigh.selector);
        press.open(_work(), _file(), 1001, Edition.Terms(1, 0, 0, 5, 0), Edition.Early(0, 0, 0), "");
    }

    function test_OnlyTheArtistEndsIt() public {
        Edition edition = _open(Edition.Terms(1 ether, 0, 0, 10, 0));
        _take(edition, omar, 1, 1 ether);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, address(this)));
        edition.close();
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, address(this)));
        edition.setRoyalty(address(this), 1000);
        vm.prank(sara);
        edition.close();
        _refused(edition, omar, 1, 1 ether, Edition.Over.selector);

        Edition later = _open(Edition.Terms(1 ether, start + 50, 0, 10, 0));
        vm.prank(sara);
        later.close();
        vm.warp(start + 60);
        _refused(later, omar, 1, 1 ether, Edition.Over.selector);
    }

    function test_AnArtistWhoRefusesMoneyStillSells() public {
        Picky picky = new Picky();
        bytes memory data = abi.encodeCall(
            press.open, (_work(), _file(), 0, Edition.Terms(1 ether, 0, 0, 10, 0), Edition.Early(0, 0, 0), "")
        );
        Edition edition = Edition(abi.decode(picky.run(address(press), 0, data), (address)));
        _take(edition, omar, 1, 1 ether);
        assertEq(address(edition).balance, 0.99 ether);
        vm.expectRevert(Edition.CannotSend.selector);
        edition.collect();
        picky.setOpen(true);
        edition.collect();
        assertEq(address(picky).balance, 0.99 ether);

        picky.setOpen(false);
        _take(edition, omar, 1, 1 ether);
        picky.setOpen(true);
        _take(edition, omar, 1, 1 ether);
        assertEq(address(picky).balance, 2.97 ether, "the next sale brings the money of the last one along");
        assertEq(address(edition).balance, 0);
    }

    function test_FeeStaysAsItWas() public {
        Edition edition = _open(Edition.Terms(1 ether, 0, 0, 10, 0));
        market.setFee(500);
        _take(edition, omar, 1, 1 ether);
        assertEq(treasury.balance, 0.01 ether);
    }

    function test_PausedMarketStopsIt() public {
        Edition edition = _open(Edition.Terms(1 ether, 0, 0, 10, 0));
        market.setPaused(true);
        _refused(edition, omar, 1, 1 ether, Edition.Paused.selector);
        market.setPaused(false);
        _take(edition, omar, 1, 1 ether);
    }

    function test_WithoutAnArtistItIsOver() public {
        Edition edition = _open(Edition.Terms(1 ether, 0, 0, 10, 0));
        vm.prank(sara);
        edition.renounceOwnership();
        _refused(edition, omar, 1, 1 ether, Edition.Over.selector);
        vm.expectRevert(Edition.CannotSend.selector);
        edition.collect();
    }

    function test_TheBlueprintIsClosed() public {
        Edition blueprint = Edition(press.blueprint());
        _refused(blueprint, omar, 1, 0, Edition.Over.selector);
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        blueprint.initialize(omar, _work(), _file(), 0, Edition.Terms(0, 0, 0, 5, 0), Edition.Early(0, 0, 0), "");
        Edition edition = _open(Edition.Terms(1 ether, 0, 0, 10, 0));
        vm.expectRevert(Initializable.InvalidInitialization.selector);
        edition.initialize(omar, _work(), _file(), 0, Edition.Terms(0, 0, 0, 5, 0), Edition.Early(0, 0, 0), "");
    }

    function test_CopiesAreSoldInTheMarket() public {
        Edition edition = _open(Edition.Terms(0, 0, 0, 10, 0));
        _take(edition, omar, 1, 0);
        Market.Ask[] memory asks = new Market.Ask[](1);
        asks[0] = Market.Ask(address(edition), 1, 2 ether, start + 1 days);
        vm.prank(omar);
        market.list(asks);
        Market.Want[] memory wants = new Market.Want[](1);
        wants[0] = Market.Want(address(edition), 1, 2 ether);
        vm.prank(lena);
        market.buy{value: 2 ether}(wants);
        assertEq(edition.ownerOf(1), lena);
        assertEq(sara.balance, 0.1 ether, "the artist's share of the resale");
    }

    /// Whatever people try, nobody gets more than the terms allow and every coin arrives.
    function testFuzz_TermsHold(uint96 price, uint32 copies, uint32 each, uint256 luck) public {
        price = uint96(bound(price, 0, 1 ether));
        copies = uint32(bound(copies, 1, 30));
        each = uint32(bound(each, 0, 12));
        Edition edition = _open(Edition.Terms(price, 0, 0, copies, each));
        address[3] memory people = [omar, lena, makeAddr("third")];
        vm.deal(people[2], 100 ether);
        for (uint256 i; i < 12; ++i) {
            luck = uint256(keccak256(abi.encode(luck)));
            address who = people[luck % 3];
            uint256 count = (luck >> 8) % 23;
            vm.deal(who, 100 ether);
            vm.prank(who);
            try edition.take{value: price * count}(count, 0) {} catch {}
        }
        uint256 sold = edition.totalSupply();
        assertLe(sold, copies);
        assertEq(sold, edition.taken(people[0]) + edition.taken(people[1]) + edition.taken(people[2]));
        for (uint256 i; i < 3; ++i) {
            if (each != 0) assertLe(edition.taken(people[i]), each);
            assertEq(edition.balanceOf(people[i]), edition.taken(people[i]));
        }
        assertEq(sara.balance + treasury.balance, sold * price);
        assertEq(address(edition).balance, 0);
    }

    function _open(Edition.Terms memory terms) private returns (Edition) {
        vm.prank(sara);
        return press.open(_work(), _file(), 500, terms, Edition.Early(0, 0, 0), "");
    }

    function _take(Edition edition, address who, uint256 count, uint256 value) private {
        vm.prank(who);
        edition.take{value: value}(count, 0);
    }

    function _refused(Edition edition, address who, uint256 count, uint256 value, bytes4 why) private {
        _refusedAt(edition, who, count, 0, value, why);
    }

    function _refusedAt(Edition edition, address who, uint256 count, uint256 seat, uint256 value, bytes4 why) private {
        vm.prank(who);
        vm.expectRevert(why);
        edition.take{value: value}(count, seat);
    }

    function _badTerms(Edition.Terms memory terms, bytes memory invited) private {
        vm.expectRevert(Edition.BadTerms.selector);
        press.open(_work(), _file(), 0, terms, Edition.Early(0, start + 10, 0), invited);
    }

    function _work() private pure returns (Collection.Work memory work) {
        work = Collection.Work("Dallah", 'Says "drink"', "image/webp", new Collection.Trait[](2));
        work.traits[0] = Collection.Trait("Metal", "Brass");
        work.traits[1] = Collection.Trait("Hour", "Dusk");
    }

    function _file() private pure returns (bytes[] memory file) {
        file = new bytes[](2);
        (file[0], file[1]) = ("a small ", "file");
    }

    function _decode(string memory uri) private pure returns (string memory) {
        bytes memory all = bytes(uri);
        bytes memory rest = new bytes(all.length - 29);
        for (uint256 i; i < rest.length; ++i) {
            rest[i] = all[i + 29];
        }
        return string(Base64.decode(string(rest)));
    }
}
