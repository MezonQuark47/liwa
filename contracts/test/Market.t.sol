// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test} from "forge-std/Test.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Market} from "../src/Market.sol";
import {Careless, Greedy, Liar, Picky, Plain, Stuck, WithRoyalty} from "./Helpers.sol";

contract MarketTest is Test {
    Market market;
    Plain plain;
    address admin = makeAddr("admin");
    address treasury = makeAddr("treasury");
    address sara = makeAddr("sara");
    address omar = makeAddr("omar");
    address lena = makeAddr("lena");
    address artist = makeAddr("artist");
    uint48 soon;

    function setUp() public {
        vm.warp(1_800_000_000);
        soon = uint48(block.timestamp + 7 days);
        market = new Market(admin, treasury);
        plain = new Plain();
        for (uint256 i; i < 5; ++i) {
            plain.mint(sara);
        }
        vm.prank(sara);
        plain.setApprovalForAll(address(market), true);
        vm.deal(sara, 100 ether);
        vm.deal(omar, 100 ether);
        vm.deal(lena, 100 ether);
    }

    // Fixed price

    function test_ListAndBuy() public {
        _list(plain, 1, 2 ether);
        assertEq(plain.ownerOf(1), sara, "a listed token stays with its seller");
        _buy(omar, address(plain), 1, 2 ether, 2 ether);
        assertEq(plain.ownerOf(1), omar);
        assertEq(sara.balance, 101.98 ether);
        assertEq(treasury.balance, 0.02 ether);
        assertEq(omar.balance, 98 ether);
        assertEq(address(market).balance, 0);
        (address seller,,,) = market.listings(address(plain), 1);
        assertEq(seller, address(0));
    }

    function test_BuyGivesChange() public {
        _list(plain, 1, 2 ether);
        _buy(omar, address(plain), 1, 3 ether, 3 ether);
        assertEq(omar.balance, 98 ether);
    }

    function test_ListingAgainChangesThePrice() public {
        _list(plain, 1, 2 ether);
        _list(plain, 1, 1 ether);
        _buy(omar, address(plain), 1, 2 ether, 2 ether);
        assertEq(omar.balance, 99 ether, "the buyer pays the lower price");
    }

    function test_BuyerIsSafeFromAHigherPrice() public {
        _list(plain, 1, 2 ether);
        Market.Want[] memory wants = _wants(address(plain), 1, 2 ether);
        _list(plain, 1, 9 ether);
        vm.prank(omar);
        vm.expectRevert(Market.PriceWentUp.selector);
        market.buy{value: 9 ether}(wants);
    }

    function test_BuyNeedsEnoughMoney() public {
        _list(plain, 1, 2 ether);
        vm.deal(address(market), 50 ether);
        vm.prank(omar);
        vm.expectRevert(Market.NotEnough.selector);
        market.buy{value: 1 ether}(_wants(address(plain), 1, 2 ether));
    }

    function test_ListRefusals() public {
        Market.Ask[] memory asks = _asks(plain, 1, 1 ether);
        vm.prank(omar);
        vm.expectRevert(Market.NotYours.selector);
        market.list(asks);

        asks[0].price = 0;
        vm.prank(sara);
        vm.expectRevert(Market.BadPrice.selector);
        market.list(asks);

        asks[0].price = 1;
        asks[0].until = uint48(block.timestamp);
        vm.prank(sara);
        vm.expectRevert(Market.BadTime.selector);
        market.list(asks);

        asks[0].until = uint48(block.timestamp + 181 days);
        vm.prank(sara);
        vm.expectRevert(Market.BadTime.selector);
        market.list(asks);

        asks[0].until = soon;
        vm.startPrank(sara);
        plain.setApprovalForAll(address(market), false);
        vm.expectRevert(Market.NotApproved.selector);
        market.list(asks);
        plain.approve(address(market), 1);
        market.list(asks);
        vm.stopPrank();
    }

    function test_ListingRunsOut() public {
        _list(plain, 1, 1 ether);
        vm.warp(soon);
        uint256 before = vm.snapshotState();
        _buy(omar, address(plain), 1, 1 ether, 1 ether);
        vm.revertToState(before);
        vm.warp(soon + 1);
        vm.prank(omar);
        vm.expectRevert(Market.Expired.selector);
        market.buy{value: 1 ether}(_wants(address(plain), 1, 1 ether));
    }

    function test_ListingDiesWhenTheTokenLeaves() public {
        _list(plain, 1, 1 ether);
        vm.prank(sara);
        plain.transferFrom(sara, lena, 1);
        vm.prank(lena);
        plain.setApprovalForAll(address(market), true);
        vm.prank(omar);
        vm.expectRevert(Market.NotYours.selector);
        market.buy{value: 1 ether}(_wants(address(plain), 1, 1 ether));
    }

    function test_Unlist() public {
        _list(plain, 1, 1 ether);
        vm.prank(omar);
        vm.expectRevert(Market.NotYours.selector);
        market.unlist(_tokens(plain, 1));

        vm.prank(sara);
        market.unlist(_tokens(plain, 1));
        vm.prank(omar);
        vm.expectRevert(Market.NotListed.selector);
        market.buy{value: 1 ether}(_wants(address(plain), 1, 1 ether));

        vm.prank(sara);
        vm.expectRevert(Market.NotListed.selector);
        market.unlist(_tokens(plain, 1));
    }

    function test_AnyoneClearsADeadListing() public {
        _list(plain, 1, 1 ether);
        vm.prank(sara);
        plain.transferFrom(sara, lena, 1);
        vm.prank(lena);
        market.unlist(_tokens(plain, 1));
        vm.prank(lena);
        plain.transferFrom(lena, sara, 1);
        vm.prank(omar);
        vm.expectRevert(Market.NotListed.selector);
        market.buy{value: 1 ether}(_wants(address(plain), 1, 1 ether));
    }

    // Cart

    function test_CartSkipsWhatIsGone() public {
        for (uint256 id = 1; id <= 4; ++id) {
            _list(plain, id, uint96(id * 1 ether));
        }
        _buy(lena, address(plain), 2, 2 ether, 2 ether);
        _list(plain, 3, 7 ether);

        Market.Want[] memory wants = new Market.Want[](5);
        for (uint256 i; i < 4; ++i) {
            wants[i] = Market.Want(address(plain), i + 1, uint96((i + 1) * 1 ether));
        }
        wants[4] = wants[0];
        vm.prank(omar);
        market.buy{value: 11 ether}(wants);
        assertEq(plain.ownerOf(1), omar);
        assertEq(plain.ownerOf(2), lena);
        assertEq(plain.ownerOf(3), sara);
        assertEq(plain.ownerOf(4), omar);
        assertEq(omar.balance, 95 ether, "pays for two and gets the rest back");
        assertEq(address(market).balance, 0);
    }

    function test_CartWithNothingLeftReverts() public {
        Market.Want[] memory wants = new Market.Want[](2);
        wants[0] = Market.Want(address(plain), 1, 1 ether);
        wants[1] = Market.Want(address(plain), 2, 1 ether);
        vm.prank(omar);
        vm.expectRevert(Market.NothingBought.selector);
        market.buy{value: 2 ether}(wants);
        vm.prank(omar);
        vm.expectRevert(Market.NothingBought.selector);
        market.buy{value: 2 ether}(new Market.Want[](0));
    }

    function test_CartNeverSpendsOtherPeoplesMoney() public {
        vm.prank(lena);
        market.offer{value: 50 ether}(address(plain), 5, false, soon);
        _list(plain, 1, 1 ether);
        _list(plain, 2, 1 ether);
        Market.Want[] memory wants = new Market.Want[](2);
        wants[0] = Market.Want(address(plain), 1, 1 ether);
        wants[1] = Market.Want(address(plain), 2, 1 ether);
        vm.prank(omar);
        market.buy{value: 1.5 ether}(wants);
        assertEq(plain.ownerOf(1), omar);
        assertEq(plain.ownerOf(2), sara);
        assertEq(address(market).balance, 50 ether);
        assertEq(omar.balance, 99 ether);
    }

    function test_BuyForIsClosedToOthers() public {
        _list(plain, 1, 1 ether);
        vm.deal(address(market), 5 ether);
        vm.prank(omar);
        vm.expectRevert(Market.NotYours.selector);
        market.buyFor(omar, Market.Want(address(plain), 1, 1 ether), 1 ether);
    }

    // Offers

    function test_OfferAndAccept() public {
        _list(plain, 1, 9 ether);
        vm.prank(omar);
        uint256 number = market.offer{value: 3 ether}(address(plain), 1, false, soon);
        assertEq(address(market).balance, 3 ether);
        vm.prank(sara);
        market.accept(number, 1);
        assertEq(plain.ownerOf(1), omar);
        assertEq(sara.balance, 102.97 ether);
        assertEq(treasury.balance, 0.03 ether);
        assertEq(address(market).balance, 0);
        (address seller,,,) = market.listings(address(plain), 1);
        assertEq(seller, address(0), "the listing goes with the token");
        vm.prank(sara);
        vm.expectRevert(Market.NoOffer.selector);
        market.accept(number, 1);
    }

    function test_OfferForAnyToken() public {
        vm.prank(omar);
        uint256 number = market.offer{value: 3 ether}(address(plain), 99, true, soon);
        vm.prank(sara);
        market.accept(number, 4);
        assertEq(plain.ownerOf(4), omar);
    }

    function test_OfferIsForItsTokenOnly() public {
        vm.prank(omar);
        uint256 number = market.offer{value: 3 ether}(address(plain), 1, false, soon);
        vm.prank(sara);
        vm.expectRevert(Market.WrongToken.selector);
        market.accept(number, 2);
        vm.prank(lena);
        vm.expectRevert(Market.NotYours.selector);
        market.accept(number, 1);
    }

    function test_WithdrawOffer() public {
        vm.prank(omar);
        uint256 number = market.offer{value: 3 ether}(address(plain), 1, false, soon);
        vm.prank(lena);
        vm.expectRevert(Market.NotYours.selector);
        market.withdrawOffer(number);
        vm.warp(soon + 1);
        vm.prank(sara);
        vm.expectRevert(Market.Expired.selector);
        market.accept(number, 1);
        vm.prank(omar);
        market.withdrawOffer(number);
        assertEq(omar.balance, 100 ether);
        vm.prank(omar);
        vm.expectRevert(Market.NotYours.selector);
        market.withdrawOffer(number);
    }


    function test_OfferRefusals() public {
        vm.startPrank(omar);
        vm.expectRevert(Market.BadPrice.selector);
        market.offer(address(plain), 1, false, soon);
        vm.expectRevert(Market.BadTime.selector);
        market.offer{value: 1}(address(plain), 1, false, uint48(block.timestamp));
        vm.expectRevert(Market.BadAddress.selector);
        market.offer{value: 1}(lena, 1, false, soon);
        vm.stopPrank();
    }

    // Auctions

    function test_AuctionFromStartToEnd() public {
        _open(1, 1 ether, 1 days);
        assertEq(plain.ownerOf(1), address(market));
        assertEq(market.leastBid(address(plain), 1), 1 ether);

        vm.warp(block.timestamp + 30 days);
        _bid(omar, 1, 1 ether);
        assertEq(_ends(1), block.timestamp + 1 days, "the first bid starts the clock");

        assertEq(market.leastBid(address(plain), 1), 1.05 ether);
        vm.prank(lena);
        vm.expectRevert(abi.encodeWithSelector(Market.TooLow.selector, 1.05 ether));
        market.bid{value: 1.04 ether}(address(plain), 1);
        _bid(lena, 1, 2 ether);
        assertEq(omar.balance, 100 ether, "the bidder before is paid back at once");
        assertEq(address(market).balance, 2 ether);

        vm.expectRevert(Market.AuctionRunning.selector);
        market.settle(address(plain), 1);
        vm.warp(_ends(1));
        vm.prank(omar);
        vm.expectRevert(Market.AuctionOver.selector);
        market.bid{value: 5 ether}(address(plain), 1);

        market.settle(address(plain), 1);
        assertEq(plain.ownerOf(1), lena);
        assertEq(sara.balance, 101.98 ether);
        assertEq(address(market).balance, 0);
        vm.expectRevert(Market.NoAuction.selector);
        market.settle(address(plain), 1);
    }

    function test_LateBidAddsTime() public {
        _open(1, 1 ether, 1 days);
        _bid(omar, 1, 1 ether);
        uint256 ends = _ends(1);
        vm.warp(ends - 10 minutes);
        _bid(lena, 1, 2 ether);
        assertEq(_ends(1), ends, "exactly ten minutes left is not late");
        vm.warp(ends - 3);
        _bid(omar, 1, 3 ether);
        assertEq(_ends(1), ends - 3 + 10 minutes);
    }

    function test_CancelBeforeTheFirstBid() public {
        _open(1, 1 ether, 1 days);
        vm.prank(omar);
        vm.expectRevert(Market.NotYours.selector);
        market.cancelAuction(address(plain), 1);
        vm.prank(sara);
        market.cancelAuction(address(plain), 1);
        assertEq(plain.ownerOf(1), sara);

        _open(1, 1 ether, 1 days);
        _bid(omar, 1, 1 ether);
        vm.prank(sara);
        vm.expectRevert(Market.AuctionRunning.selector);
        market.cancelAuction(address(plain), 1);
    }

    function test_AuctionRefusals() public {
        vm.startPrank(sara);
        vm.expectRevert(Market.BadPrice.selector);
        market.openAuction(address(plain), 1, 0, 1 days);
        vm.expectRevert(Market.BadTime.selector);
        market.openAuction(address(plain), 1, 1, 9 minutes);
        vm.expectRevert(Market.BadTime.selector);
        market.openAuction(address(plain), 1, 1, 31 days);
        vm.stopPrank();
        vm.prank(omar);
        vm.expectRevert(Market.NotYours.selector);
        market.openAuction(address(plain), 1, 1, 1 days);
        vm.expectRevert(Market.NoAuction.selector);
        market.bid{value: 1}(address(plain), 1);
        vm.expectRevert(Market.NoAuction.selector);
        market.settle(address(plain), 1);
        _open(1, 1 ether, 1 days);
        vm.expectRevert(Market.AuctionRunning.selector);
        market.settle(address(plain), 1);
        vm.expectRevert(Market.NoAuction.selector);
        market.returnBid(address(plain), 1);
    }

    function test_AuctionEndsTheListing() public {
        _list(plain, 1, 1 ether);
        _open(1, 1 ether, 1 days);
        vm.prank(omar);
        vm.expectRevert(Market.NotListed.selector);
        market.buy{value: 1 ether}(_wants(address(plain), 1, 1 ether));
    }

    function test_BidComesBackWhenTheTokenIsStuck() public {
        Stuck stuck = new Stuck();
        stuck.mint(sara);
        vm.startPrank(sara);
        stuck.setApprovalForAll(address(market), true);
        market.openAuction(address(stuck), 1, 1 ether, 1 days);
        vm.stopPrank();
        vm.prank(omar);
        market.bid{value: 4 ether}(address(stuck), 1);
        stuck.freeze(true);
        vm.warp(block.timestamp + 1 days);
        vm.expectRevert("frozen");
        market.settle(address(stuck), 1);
        vm.expectRevert(Market.AuctionRunning.selector);
        market.returnBid(address(stuck), 1);
        vm.warp(block.timestamp + 7 days);
        market.returnBid(address(stuck), 1);
        assertEq(omar.balance, 100 ether);
        assertEq(address(market).balance, 0);
        stuck.freeze(false);
        vm.prank(sara);
        market.cancelAuction(address(stuck), 1);
        assertEq(stuck.ownerOf(1), sara);
    }

    // Collections that do not play by the rules

    function test_ALiarCannotWipeOutABid() public {
        Liar liar = new Liar();
        liar.setHolder(address(this));
        vm.expectRevert(Market.NotMoved.selector);
        market.openAuction(address(liar), 1, 1 ether, 1 days);

        // It could still move the token for real once and lie later.
        Shifty shifty = new Shifty();
        market.openAuction(address(shifty), 1, 1 ether, 1 days);
        vm.prank(omar);
        market.bid{value: 5 ether}(address(shifty), 1);
        vm.expectRevert(Market.AuctionRunning.selector);
        market.openAuction(address(shifty), 1, 1 ether, 1 days);
        vm.warp(block.timestamp + 9 days);
        market.returnBid(address(shifty), 1);
        assertEq(omar.balance, 100 ether);
    }

    function test_NobodySellsATokenTheyDoNotHold() public {
        Careless careless = new Careless();
        careless.give(sara, 1);
        vm.prank(omar);
        vm.expectRevert(Market.NotYours.selector);
        market.openAuction(address(careless), 1, 1, 1 days);
        vm.prank(omar);
        uint256 number = market.offer{value: 1}(address(careless), 1, false, soon);
        vm.prank(omar);
        vm.expectRevert(Market.NotYours.selector);
        market.accept(number, 1);
        assertEq(careless.ownerOf(1), sara);
    }

    // Royalties and fees

    function test_RoyaltyIsPaidAndCapped() public {
        WithRoyalty token = new WithRoyalty();
        token.setRoyalty(artist, 500);
        token.mint(sara);
        token.mint(sara);
        vm.prank(sara);
        token.setApprovalForAll(address(market), true);
        _list(token, 1, 10 ether);
        _buy(omar, address(token), 1, 10 ether, 10 ether);
        assertEq(artist.balance, 0.5 ether);
        assertEq(sara.balance, 109.4 ether);

        token.setRoyalty(artist, 9000);
        _list(token, 2, 10 ether);
        _buy(omar, address(token), 2, 10 ether, 10 ether);
        assertEq(artist.balance, 1.5 ether, "ten percent at most");
    }

    function test_CollectionWithoutRoyaltiesStillSells() public {
        Careless careless = new Careless(); // has no royaltyInfo at all
        careless.give(sara, 1);
        _listAt(address(careless), 1, 1 ether);
        _buy(omar, address(careless), 1, 1 ether, 1 ether);
        assertEq(careless.ownerOf(1), omar);
        assertEq(sara.balance, 100.99 ether);

        Silent silent = new Silent();
        (address to, uint256 amount) = market.royaltyOf(address(silent), 1, 1 ether);
        assertEq(to, address(0));
        assertEq(amount, 0);
    }

    function test_FeeStaysAsItWasWhenListed() public {
        _list(plain, 1, 10 ether);
        vm.prank(admin);
        market.setFee(500);
        _buy(omar, address(plain), 1, 10 ether, 10 ether);
        assertEq(treasury.balance, 0.1 ether);
        _list(plain, 2, 10 ether);
        _buy(omar, address(plain), 2, 10 ether, 10 ether);
        assertEq(treasury.balance, 0.6 ether);
    }

    // People and contracts that refuse money

    function test_RefusedMoneyWaits() public {
        Picky picky = new Picky();
        vm.deal(address(picky), 10 ether);
        _open(1, 1 ether, 1 days);
        picky.run(address(market), 2 ether, abi.encodeCall(market.bid, (address(plain), 1)));
        _bid(omar, 1, 3 ether);
        assertEq(market.owed(address(picky)), 2 ether, "a bidder that refuses money cannot block the next bid");
        assertEq(address(market).balance, 5 ether);
        vm.expectRevert(Market.CannotSend.selector);
        market.collect(address(picky));
        picky.setOpen(true);
        market.collect(address(picky));
        assertEq(address(picky).balance, 10 ether);
        vm.expectRevert(Market.NothingOwed.selector);
        market.collect(address(picky));
    }

    function test_SellerThatRefusesMoneyStillSells() public {
        Picky picky = new Picky();
        uint256 id = plain.mint(address(picky));
        picky.run(address(plain), 0, abi.encodeCall(plain.setApprovalForAll, (address(market), true)));
        picky.run(address(market), 0, abi.encodeCall(market.list, (_asks(plain, id, 1 ether))));
        _buy(omar, address(plain), id, 1 ether, 1 ether);
        assertEq(plain.ownerOf(id), omar);
        assertEq(market.owed(address(picky)), 0.99 ether);
    }

    function test_NoSecondTradeWhileBeingPaid() public {
        Greedy greedy = new Greedy(market);
        uint256 id = plain.mint(address(greedy));
        vm.prank(omar);
        uint256 number = market.offer{value: 5 ether}(address(plain), id, false, soon);
        greedy.run(address(plain), 0, abi.encodeCall(plain.setApprovalForAll, (address(market), true)));
        greedy.plan(abi.encodeCall(market.accept, (number, id)));
        greedy.run(address(market), 0, abi.encodeCall(market.accept, (number, id)));
        assertTrue(greedy.tried());
        assertFalse(greedy.worked());
        assertEq(address(market).balance, 0);
        assertEq(address(greedy).balance, 4.95 ether);
    }

    function test_CollectCannotBeEnteredTwice() public {
        Greedy greedy = new Greedy(market);
        vm.deal(address(greedy), 2 ether);
        greedy.plan(abi.encodeCall(market.collect, (address(greedy))));
        // The first payment runs out of gas while the receiver tries to be clever, so it waits in `owed`.
        vm.prank(omar);
        market.offer{value: 10 ether}(address(plain), 1, false, soon);
        greedy.run(address(market), 2 ether, abi.encodeCall(market.offer, (address(plain), 1, false, soon)));
        greedy.run(address(market), 0, abi.encodeCall(market.withdrawOffer, (2)));
        if (market.owed(address(greedy)) > 0) market.collect(address(greedy));
        assertEq(address(greedy).balance, 2 ether);
        assertEq(address(market).balance, 10 ether);
    }

    // Owner

    function test_PauseStopsTradesButNeverExits() public {
        _list(plain, 1, 1 ether);
        _open(2, 1 ether, 1 days);
        _bid(omar, 2, 1 ether);
        _open(3, 1 ether, 1 days);
        vm.prank(omar);
        uint256 number = market.offer{value: 1 ether}(address(plain), 4, false, soon);

        vm.expectRevert();
        market.setPaused(true);
        vm.prank(admin);
        market.setPaused(true);

        bytes4 no = Market.Paused.selector;
        Market.Ask[] memory asks = _asks(plain, 4, 1 ether);
        vm.startPrank(sara);
        vm.expectRevert(no);
        market.list(asks);
        vm.expectRevert(no);
        market.accept(number, 4);
        vm.expectRevert(no);
        market.openAuction(address(plain), 4, 1, 1 days);
        vm.expectRevert(no);
        market.bid{value: 9 ether}(address(plain), 2);
        vm.expectRevert(no);
        market.offer{value: 1}(address(plain), 1, false, soon);
        vm.expectRevert(no);
        market.buy{value: 1 ether}(_wants(address(plain), 1, 1 ether));

        market.unlist(_tokens(plain, 1));
        market.cancelAuction(address(plain), 3);
        vm.stopPrank();
        vm.prank(omar);
        market.withdrawOffer(number);
        vm.warp(block.timestamp + 1 days);
        market.settle(address(plain), 2);
        assertEq(plain.ownerOf(2), omar);
        assertEq(address(market).balance, 0);
    }

    function test_OwnerLimits() public {
        vm.startPrank(admin);
        vm.expectRevert(Market.BadFee.selector);
        market.setFee(501);
        vm.expectRevert(Market.BadAddress.selector);
        market.setTreasury(address(0));
        market.setTreasury(lena);
        vm.stopPrank();
        assertEq(market.treasury(), lena);
        vm.expectRevert();
        market.setFee(1);
        vm.expectRevert();
        market.setTreasury(omar);
    }

    function test_PlainTransfersAreRefused() public {
        vm.prank(omar);
        (bool ok,) = address(market).call{value: 1 ether}("");
        assertFalse(ok);
    }

    // Any numbers

    function testFuzz_MoneyAddsUp(uint96 price, uint16 fee, uint96 royalty, uint96 extra) public {
        price = uint96(bound(price, 1, 1_000_000 ether));
        extra = uint96(bound(extra, 0, 1000 ether));
        fee = uint16(bound(fee, 0, 500));
        royalty = uint96(bound(royalty, 0, 10_000));
        vm.prank(admin);
        market.setFee(fee);
        WithRoyalty token = new WithRoyalty();
        token.setRoyalty(artist, royalty);
        token.mint(sara);
        vm.prank(sara);
        token.setApprovalForAll(address(market), true);
        _list(token, 1, price);
        vm.deal(omar, uint256(price) + extra);
        uint256 before = sara.balance;
        _buy(omar, address(token), 1, price, uint256(price) + extra);
        uint256 got = sara.balance - before;
        assertEq(got + artist.balance + treasury.balance, price);
        assertEq(omar.balance, extra);
        assertLe(artist.balance, uint256(price) / 10);
        assertGe(got, uint256(price) * 85 / 100);
        assertEq(address(market).balance, 0);
    }

    function testFuzz_NextBidIsAlwaysHigher(uint96 first) public {
        first = uint96(bound(first, 1, type(uint96).max / 2));
        _open(1, 1, 1 days);
        vm.deal(omar, first);
        _bid(omar, 1, first);
        uint256 least = market.leastBid(address(plain), 1);
        assertGt(least, first);
        assertLe(least, uint256(first) + uint256(first) / 20 + 1);
    }

    // Helpers

    function _asks(Plain token, uint256 id, uint96 price) internal view returns (Market.Ask[] memory asks) {
        asks = new Market.Ask[](1);
        asks[0] = Market.Ask(address(token), id, price, soon);
    }

    function _wants(address token, uint256 id, uint96 most) internal pure returns (Market.Want[] memory wants) {
        wants = new Market.Want[](1);
        wants[0] = Market.Want(token, id, most);
    }

    function _tokens(Plain token, uint256 id) internal pure returns (Market.Token[] memory tokens) {
        tokens = new Market.Token[](1);
        tokens[0] = Market.Token(address(token), id);
    }

    function _list(Plain token, uint256 id, uint96 price) internal {
        _listAt(address(token), id, price);
    }

    function _listAt(address token, uint256 id, uint96 price) internal {
        Market.Ask[] memory asks = _asks(Plain(token), id, price);
        vm.prank(sara);
        market.list(asks);
    }

    function _buy(address who, address token, uint256 id, uint96 most, uint256 value) internal {
        Market.Want[] memory wants = _wants(token, id, most);
        vm.prank(who);
        market.buy{value: value}(wants);
    }

    function _open(uint256 id, uint96 reserve, uint32 length) internal {
        vm.prank(sara);
        market.openAuction(address(plain), id, reserve, length);
    }

    function _bid(address who, uint256 id, uint256 amount) internal {
        vm.prank(who);
        market.bid{value: amount}(address(plain), id);
    }

    function _ends(uint256 id) internal view returns (uint256 ends) {
        (,,,, ends,,) = market.auctions(address(plain), id);
    }
}

/// @dev Hands the token over for real and then claims it never left.
contract Shifty {
    address holder = msg.sender;

    function ownerOf(uint256) external view returns (address) {
        return holder;
    }

    function transferFrom(address, address to, uint256) external {
        holder = to == address(0) ? address(0) : to;
    }
}

/// @dev Answers every call with nothing.
contract Silent {
    fallback() external {}
}
