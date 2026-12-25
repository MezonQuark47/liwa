// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test} from "forge-std/Test.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Market} from "../src/Market.sol";
import {Offers} from "../src/Offers.sol";
import {Careless, Greedy, Liar, Picky, Plain, Stuck, WithRoyalty} from "./Helpers.sol";

contract OffersTest is Test {
    Market market;
    Offers offers;
    Plain plain;
    address admin = makeAddr("admin");
    address treasury = makeAddr("treasury");
    address sara = makeAddr("sara");
    address omar = makeAddr("omar");
    address lena = makeAddr("lena");
    uint48 soon;

    function setUp() public {
        vm.warp(1_800_000_000);
        soon = uint48(block.timestamp + 7 days);
        market = new Market(admin, treasury);
        offers = new Offers(market);
        plain = new Plain();
        for (uint256 i; i < 20; ++i) {
            plain.mint(sara);
        }
        vm.prank(sara);
        plain.setApprovalForAll(address(offers), true);
        vm.deal(omar, 100 ether);
        vm.deal(lena, 100 ether);
    }

    function test_AskAndSell() public {
        uint256 number = _ask(omar, address(plain), 2 ether, 3, "");
        assertEq(address(offers).balance, 6 ether);
        vm.expectEmit(address(offers));
        emit Offers.Matched(number, address(plain), 7, omar, sara, 2 ether, 0.02 ether, 0);
        _sell(sara, number, 7);
        assertEq(plain.ownerOf(7), omar);
        assertEq(sara.balance, 1.98 ether);
        assertEq(treasury.balance, 0.02 ether);
        assertEq(address(offers).balance, 4 ether);
        assertEq(_left(number), 2);
        _sell(sara, number, 8);
        _sell(sara, number, 9);
        (address maker,,,,,,) = offers.offers(number);
        assertEq(maker, address(0), "nothing is left of an offer that was filled");
        _refused(sara, number, 10, Offers.NoOffer.selector);
    }

    function test_SellManyAndLeaveOutWhatDoesNotFit() public {
        uint256 one = _ask(omar, address(plain), 1 ether, 2, "");
        uint256 two = _ask(lena, address(plain), 3 ether, 1, hex"02"); // only number 1
        Offers.Match[] memory matches = new Offers.Match[](6);
        matches[0] = Offers.Match(two, 5); // not marked
        matches[1] = Offers.Match(two, 1);
        matches[2] = Offers.Match(one, 1); // sold a moment ago
        matches[3] = Offers.Match(one, 2);
        matches[4] = Offers.Match(one, 3);
        matches[5] = Offers.Match(one, 4); // one too many
        vm.prank(sara);
        offers.sell(matches);
        assertEq(plain.ownerOf(1), lena);
        assertEq(plain.ownerOf(2), omar);
        assertEq(plain.ownerOf(3), omar);
        assertEq(plain.ownerOf(4), sara);
        assertEq(plain.ownerOf(5), sara);
        assertEq(sara.balance, 4.95 ether);
        assertEq(address(offers).balance, 0);

        vm.prank(sara);
        vm.expectRevert(Offers.NothingSold.selector);
        offers.sell(matches);
        vm.expectRevert(Offers.NothingSold.selector);
        offers.sell(new Offers.Match[](0));
    }

    function test_MarkedPiecesOnly() public {
        // Numbers 3, 8 and 17.
        uint256 number = _ask(omar, address(plain), 1 ether, 3, hex"080102");
        for (uint256 id; id < 40; ++id) {
            assertEq(offers.covers(number, id), id == 3 || id == 8 || id == 17);
        }
        assertFalse(offers.covers(number, type(uint256).max));
        _refused(sara, number, 4, Offers.WrongToken.selector);
        _refused(sara, number, 19, Offers.WrongToken.selector);
        _sell(sara, number, 17);
        assertEq(plain.ownerOf(17), omar);
    }

    function testFuzz_MarksAreReadRight(bytes memory marks, uint256 id) public {
        vm.assume(marks.length > 0 && marks.length < 300);
        id = bound(id, 0, marks.length * 8 + 20);
        uint256 number = _ask(omar, address(plain), 1, 1, marks);
        bool marked = id < marks.length * 8 && (uint8(marks[id / 8]) >> (id % 8)) & 1 == 1;
        assertEq(offers.covers(number, id), marked);
    }

    function test_Withdraw() public {
        uint256 number = _ask(omar, address(plain), 1 ether, 5, "");
        _sell(sara, number, 1);
        vm.prank(lena);
        vm.expectRevert(Offers.NotYours.selector);
        offers.withdraw(number);
        vm.startPrank(omar);
        offers.withdraw(number);
        assertEq(omar.balance, 99 ether);
        vm.expectRevert(Offers.NotYours.selector);
        offers.withdraw(number);
        vm.stopPrank();
        _refused(sara, number, 2, Offers.NoOffer.selector);
        assertEq(address(offers).balance, 0);
    }

    function test_AskRefusals() public {
        vm.startPrank(omar);
        vm.expectRevert(Offers.BadCount.selector);
        offers.ask(address(plain), 1, 0, soon, "");
        vm.expectRevert(Offers.BadCount.selector);
        offers.ask{value: 101}(address(plain), 1, 101, soon, "");
        vm.expectRevert(Offers.BadPrice.selector);
        offers.ask(address(plain), 0, 2, soon, "");
        vm.expectRevert(Offers.BadPrice.selector);
        offers.ask{value: 3}(address(plain), 2, 2, soon, "");
        vm.expectRevert(Offers.BadPrice.selector);
        offers.ask{value: 5}(address(plain), 2, 2, soon, "");
        vm.expectRevert(Offers.BadTime.selector);
        offers.ask{value: 4}(address(plain), 2, 2, uint48(block.timestamp), "");
        vm.expectRevert(Offers.BadTime.selector);
        offers.ask{value: 4}(address(plain), 2, 2, uint48(block.timestamp + 181 days), "");
        vm.expectRevert(Offers.BadAddress.selector);
        offers.ask{value: 4}(lena, 2, 2, soon, "");
        vm.stopPrank();
    }

    function test_SellRefusals() public {
        uint256 number = _ask(omar, address(plain), 1 ether, 5, "");
        _refused(lena, number, 1, Offers.NotYours.selector);
        vm.prank(sara);
        plain.setApprovalForAll(address(offers), false);
        vm.prank(sara);
        vm.expectRevert();
        offers.sell(_one(number, 1));
        vm.warp(soon + 1);
        _refused(sara, number, 1, Offers.Expired.selector);
        vm.expectRevert(Offers.NotYours.selector);
        offers.sellFor(sara, Offers.Match(number, 1));
    }

    function test_AnOldPriceInTheMarketIsCleared() public {
        Market.Ask[] memory asks = new Market.Ask[](1);
        asks[0] = Market.Ask(address(plain), 1, 0.1 ether, soon);
        vm.startPrank(sara);
        plain.setApprovalForAll(address(market), true);
        market.list(asks);
        vm.stopPrank();
        _sell(sara, _ask(omar, address(plain), 1 ether, 1, ""), 1);
        (address seller,,,) = market.listings(address(plain), 1);
        assertEq(seller, address(0));

        // Selling to one's own offer changes nothing about it.
        asks[0].id = 2;
        vm.prank(sara);
        market.list(asks);
        vm.deal(sara, 5 ether);
        _sell(sara, _ask(sara, address(plain), 1 ether, 1, ""), 2);
        (seller,,,) = market.listings(address(plain), 2);
        assertEq(seller, sara);
    }

    function test_RoyaltyAndFee() public {
        WithRoyalty token = new WithRoyalty();
        token.setRoyalty(lena, 2000);
        token.mint(sara);
        vm.prank(sara);
        token.setApprovalForAll(address(offers), true);
        uint256 number = _ask(omar, address(token), 10 ether, 1, "");
        vm.prank(admin);
        market.setFee(500);
        _sell(sara, number, 1);
        assertEq(lena.balance, 101 ether, "ten percent at most");
        assertEq(treasury.balance, 0.1 ether, "the fee is the one of the day it was made");
        assertEq(sara.balance, 8.9 ether);
    }

    function test_RefusedMoneyWaits() public {
        Picky picky = new Picky();
        plain.mint(address(picky));
        picky.run(address(plain), 0, abi.encodeCall(plain.setApprovalForAll, (address(offers), true)));
        uint256 number = _ask(omar, address(plain), 1 ether, 1, "");
        picky.run(address(offers), 0, abi.encodeCall(offers.sell, (_one(number, 21))));
        assertEq(plain.ownerOf(21), omar);
        assertEq(offers.owed(address(picky)), 0.99 ether);
        vm.expectRevert(Offers.CannotSend.selector);
        offers.collect(address(picky));
        picky.setOpen(true);
        offers.collect(address(picky));
        assertEq(address(picky).balance, 0.99 ether);
        vm.expectRevert(Offers.NothingOwed.selector);
        offers.collect(address(picky));
    }

    function test_NoSecondSaleWhileBeingPaid() public {
        Greedy greedy = new Greedy(Market(address(offers)));
        plain.mint(address(greedy));
        plain.mint(address(greedy));
        greedy.run(address(plain), 0, abi.encodeCall(plain.setApprovalForAll, (address(offers), true)));
        uint256 number = _ask(omar, address(plain), 1 ether, 2, "");
        greedy.plan(abi.encodeCall(offers.sell, (_one(number, 22))));
        greedy.run(address(offers), 0, abi.encodeCall(offers.sell, (_one(number, 21))));
        assertTrue(greedy.tried());
        assertFalse(greedy.worked());
        assertEq(_left(number), 1);
    }

    function test_CollectionsThatLieGetNothing() public {
        Liar liar = new Liar();
        liar.setHolder(sara);
        _refused(sara, _ask(omar, address(liar), 1 ether, 1, ""), 1, Offers.NotMoved.selector);

        Careless careless = new Careless();
        careless.give(sara, 1);
        _refused(lena, _ask(omar, address(careless), 1 ether, 1, ""), 1, Offers.NotYours.selector);

        Stuck stuck = new Stuck();
        stuck.mint(sara);
        vm.prank(sara);
        stuck.setApprovalForAll(address(offers), true);
        uint256 number = _ask(omar, address(stuck), 1 ether, 1, "");
        stuck.freeze(true);
        vm.prank(sara);
        vm.expectRevert("frozen");
        offers.sell(_one(number, 1));
        vm.prank(omar);
        offers.withdraw(number);
    }

    function test_PauseStopsTradesButNeverExits() public {
        uint256 number = _ask(omar, address(plain), 1 ether, 2, "");
        vm.prank(admin);
        market.setPaused(true);
        vm.prank(omar);
        vm.expectRevert(Offers.Paused.selector);
        offers.ask{value: 1}(address(plain), 1, 1, soon, "");
        _refused(sara, number, 1, Offers.Paused.selector);
        vm.prank(omar);
        offers.withdraw(number);
        assertEq(omar.balance, 100 ether);
    }

    function _ask(address who, address collection, uint96 price, uint32 count, bytes memory marks) private returns (uint256) {
        vm.prank(who);
        return offers.ask{value: uint256(price) * count}(collection, price, count, soon, marks);
    }

    function _sell(address who, uint256 number, uint256 id) private {
        vm.prank(who);
        offers.sell(_one(number, id));
    }

    function _refused(address who, uint256 number, uint256 id, bytes4 why) private {
        vm.prank(who);
        vm.expectRevert(why);
        offers.sell(_one(number, id));
    }

    function _one(uint256 number, uint256 id) private pure returns (Offers.Match[] memory matches) {
        matches = new Offers.Match[](1);
        matches[0] = Offers.Match(number, id);
    }

    function _left(uint256 number) private view returns (uint32 left) {
        (,,,, left,,) = offers.offers(number);
    }
}

/// @dev Five people make offers, sell into them and take them back in any order. One of them refuses money at times.
contract Traders is Test {
    Offers public immutable offers;
    WithRoyalty public immutable token;
    Picky public immutable picky;
    address[] public people;
    uint256 public sales;

    /// @dev The money comes from outside, for the reason given in Market.invariant.t.sol.
    constructor(Offers offers_, WithRoyalty token_) payable {
        (offers, token, picky) = (offers_, token_, new Picky());
        people = [makeAddr("a"), makeAddr("b"), makeAddr("c"), makeAddr("d"), address(picky)];
        for (uint256 i; i < 20; ++i) {
            token.mint(people[i % 5]);
        }
        picky.setOpen(true);
        for (uint256 i; i < 5; ++i) {
            vm.prank(people[i]);
            token.setApprovalForAll(address(offers), true);
            payable(people[i]).transfer(10_000 ether);
        }
        picky.setOpen(false);
        token.setRoyalty(address(picky), 700);
    }

    function ask(uint256 who, uint96 price, uint32 count, bytes3 marks, uint32 time) external {
        price = uint96(bound(price, 1, 20 ether));
        count = uint32(bound(count, 1, 6));
        vm.prank(people[who % 5]);
        offers.ask{value: uint256(price) * count}(
            address(token), price, count, uint48(block.timestamp + bound(time, 1, 20 days)), who % 3 == 0 ? abi.encodePacked(marks) : bytes("")
        );
    }

    function sell(uint256 id, uint256 a, uint256 b) external {
        id = bound(id, 1, 20);
        address seller = token.ownerOf(id);
        Offers.Match[] memory matches = new Offers.Match[](3);
        matches[0] = Offers.Match(bound(a, 1, offers.offerCount() + 1), id);
        matches[1] = Offers.Match(bound(b, 1, offers.offerCount() + 1), id % 20 + 1);
        matches[2] = Offers.Match(bound(b, 1, offers.offerCount() + 1), (id + 4) % 20 + 1);
        vm.prank(seller);
        offers.sell(matches);
        ++sales;
    }

    function withdraw(uint256 number) external {
        number = bound(number, 1, offers.offerCount() + 1);
        (address maker,,,,,,) = offers.offers(number);
        vm.prank(maker);
        offers.withdraw(number);
    }

    function collect(uint256 who) external {
        offers.collect(people[who % 5]);
    }

    function mood(bool open_) external {
        picky.setOpen(open_);
    }

    function wait_(uint256 time) external {
        vm.warp(block.timestamp + bound(time, 1 minutes, 2 days));
    }
}

contract OffersInvariantTest is Test {
    Offers offers;
    Traders traders;
    address treasury = makeAddr("treasury");

    function setUp() public {
        vm.warp(1_800_000_000);
        offers = new Offers(new Market(address(this), treasury));
        traders = new Traders{value: 50_000 ether}(offers, new WithRoyalty());
        targetContract(address(traders));
    }

    /// The contract holds exactly what is left of the offers and what is waiting to be collected.
    function invariant_EveryCoinIsAccountedFor() public view {
        uint256 held = offers.owed(treasury);
        for (uint256 i = 1; i <= offers.offerCount(); ++i) {
            (, uint96 price,,, uint32 left,,) = offers.offers(i);
            held += uint256(price) * left;
        }
        for (uint256 i; i < 5; ++i) {
            held += offers.owed(traders.people(i));
        }
        assertEq(address(offers).balance, held);
    }

    function invariant_NoCoinIsLost() public view {
        uint256 all = address(offers).balance + treasury.balance;
        for (uint256 i; i < 5; ++i) {
            all += traders.people(i).balance;
        }
        assertEq(all, 50_000 ether);
    }

    function afterInvariant() public view {
        assertGt(offers.offerCount(), 0);
    }
}
