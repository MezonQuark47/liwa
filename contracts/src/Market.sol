// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {IERC2981} from "@openzeppelin/contracts/interfaces/IERC2981.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {LowLevelCall} from "@openzeppelin/contracts/utils/LowLevelCall.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title A market for ERC-721 tokens, paid in the chain's own coin
/// @notice A token for sale stays with its seller until somebody buys it. Tokens in an auction and the money behind
/// offers and bids are held here. The owner can stop new trades, but can never touch what is held or stop anyone
/// from taking it back.
contract Market is Ownable2Step, ReentrancyGuard {
    struct Listing {
        address seller;
        uint96 price;
        uint48 until;
        uint16 fee;
    }

    struct Auction {
        address seller;
        uint96 reserve;
        address bidder;
        uint96 bid;
        uint48 ends; // zero until the first bid starts the clock
        uint32 length;
        uint16 fee;
    }

    struct Offer {
        address maker;
        uint96 amount;
        address collection;
        uint48 until;
        uint16 fee;
        bool any; // good for every token of the collection
        uint256 id;
    }

    struct Ask {
        address collection;
        uint256 id;
        uint96 price;
        uint48 until;
    }

    struct Token {
        address collection;
        uint256 id;
    }

    struct Want {
        address collection;
        uint256 id;
        uint96 most;
    }

    enum How {
        Listing,
        Offer,
        Auction
    }

    uint256 public constant MAX_FEE = 500;
    uint256 public constant MAX_ROYALTY = 1000;
    uint256 public constant MAX_TIME = 180 days;
    uint256 public constant LAST_MINUTES = 10 minutes;
    uint256 public constant SETTLE_TIME = 7 days;

    mapping(address collection => mapping(uint256 id => Listing)) public listings;
    mapping(address collection => mapping(uint256 id => Auction)) public auctions;
    mapping(uint256 number => Offer) public offers;
    mapping(address who => uint256) public owed;

    uint256 public offerCount;
    address public treasury;
    uint16 public fee = 100;
    bool public paused;

    event Listed(address indexed collection, uint256 indexed id, address indexed seller, uint256 price, uint256 until);
    event Unlisted(address indexed collection, uint256 indexed id);
    event Sold(
        address indexed collection,
        uint256 indexed id,
        address indexed buyer,
        address seller,
        uint256 price,
        uint256 fee,
        uint256 royalty,
        How how
    );
    event Offered(
        uint256 indexed number,
        address indexed collection,
        address indexed maker,
        uint256 id,
        bool any,
        uint256 amount,
        uint256 until
    );
    event OfferClosed(uint256 indexed number, bool accepted);
    event AuctionOpened(
        address indexed collection, uint256 indexed id, address indexed seller, uint256 reserve, uint256 length
    );
    event AuctionClosed(address indexed collection, uint256 indexed id);
    event BidPlaced(address indexed collection, uint256 indexed id, address indexed bidder, uint256 amount, uint256 ends);
    event BidReturned(address indexed collection, uint256 indexed id, address indexed bidder);
    event Owed(address indexed who, uint256 amount);
    event Collected(address indexed who, uint256 amount);
    event FeeChanged(uint256 fee);
    event TreasuryChanged(address treasury);
    event PausedChanged(bool paused);

    error Paused();
    error BadPrice();
    error BadTime();
    error BadFee();
    error BadAddress();
    error NotYours();
    error NotApproved();
    error NotListed();
    error PriceWentUp();
    error NotEnough();
    error NothingBought();
    error Expired();
    error NoOffer();
    error WrongToken();
    error NoAuction();
    error AuctionRunning();
    error AuctionOver();
    error TooLow(uint256 least);
    error NotMoved();
    error NothingOwed();
    error CannotSend();

    modifier whileOpen() {
        if (paused) revert Paused();
        _;
    }

    constructor(address owner, address treasury_) Ownable(owner) {
        _setTreasury(treasury_);
    }

    // Fixed price

    /// @notice Puts tokens up for sale, or changes the price of tokens already up.
    function list(Ask[] calldata asks) external whileOpen {
        for (uint256 i; i < asks.length; ++i) {
            Ask calldata ask = asks[i];
            if (ask.price == 0) revert BadPrice();
            _checkTime(ask.until);
            IERC721 token = IERC721(ask.collection);
            if (token.ownerOf(ask.id) != msg.sender) revert NotYours();
            if (!token.isApprovedForAll(msg.sender, address(this)) && token.getApproved(ask.id) != address(this)) {
                revert NotApproved();
            }
            listings[ask.collection][ask.id] = Listing(msg.sender, ask.price, ask.until, fee);
            emit Listed(ask.collection, ask.id, msg.sender, ask.price, ask.until);
        }
    }

    /// @notice Takes tokens off sale. A listing whose seller no longer holds the token can be cleared by anyone, so
    /// that an old price does not wait for the day the token comes back.
    function unlist(Token[] calldata tokens) external {
        for (uint256 i; i < tokens.length; ++i) {
            (address collection, uint256 id) = (tokens[i].collection, tokens[i].id);
            address seller = listings[collection][id].seller;
            if (seller == address(0)) revert NotListed();
            if (seller != msg.sender && IERC721(collection).ownerOf(id) == seller) revert NotYours();
            _unlist(collection, id);
        }
    }

    /// @notice Buys one token, or a whole cart. In a cart, tokens that are gone or cost more than the buyer agreed to
    /// are left out and the change comes back.
    function buy(Want[] calldata wants) external payable nonReentrant whileOpen {
        uint256 spent;
        if (wants.length == 1) {
            spent = _buy(msg.sender, wants[0], msg.value);
        } else {
            for (uint256 i; i < wants.length; ++i) {
                try this.buyFor(msg.sender, wants[i], msg.value - spent) returns (uint256 price) {
                    spent += price;
                } catch {}
            }
            if (spent == 0) revert NothingBought();
        }
        _send(msg.sender, msg.value - spent);
    }

    /// @dev One token of a cart. The market calls this on itself so that a failure undoes only that token.
    function buyFor(address buyer, Want calldata want, uint256 budget) external returns (uint256) {
        if (msg.sender != address(this)) revert NotYours();
        return _buy(buyer, want, budget);
    }

    function _buy(address buyer, Want calldata want, uint256 budget) private returns (uint256) {
        (address collection, uint256 id) = (want.collection, want.id);
        Listing memory listing = listings[collection][id];
        if (listing.seller == address(0)) revert NotListed();
        if (block.timestamp > listing.until) revert Expired();
        if (listing.price > want.most) revert PriceWentUp();
        if (listing.price > budget) revert NotEnough();
        delete listings[collection][id];
        _move(collection, id, listing.seller, buyer);
        _pay(collection, id, listing.seller, buyer, listing.price, listing.fee, How.Listing);
        return listing.price;
    }

    // Offers

    /// @notice Offers the money sent along for one token, or with `any` for whichever token of the collection an owner
    /// is willing to give. It can be taken back at any time.
    function offer(address collection, uint256 id, bool any, uint48 until)
        external
        payable
        whileOpen
        returns (uint256 number)
    {
        uint96 amount = _coins();
        _checkTime(until);
        if (collection.code.length == 0) revert BadAddress();
        number = ++offerCount;
        offers[number] = Offer(msg.sender, amount, collection, until, fee, any, any ? 0 : id);
        emit Offered(number, collection, msg.sender, any ? 0 : id, any, amount, until);
    }

    function withdrawOffer(uint256 number) external nonReentrant {
        Offer memory offered = offers[number];
        if (offered.maker != msg.sender) revert NotYours();
        delete offers[number];
        emit OfferClosed(number, false);
        _send(msg.sender, offered.amount);
    }

    /// @notice Sells a token to the maker of an offer.
    function accept(uint256 number, uint256 id) external nonReentrant whileOpen {
        Offer memory offered = offers[number];
        if (offered.maker == address(0)) revert NoOffer();
        if (block.timestamp > offered.until) revert Expired();
        if (!offered.any && offered.id != id) revert WrongToken();
        delete offers[number];
        emit OfferClosed(number, true);
        if (listings[offered.collection][id].seller != address(0)) _unlist(offered.collection, id);
        _move(offered.collection, id, msg.sender, offered.maker);
        _pay(offered.collection, id, msg.sender, offered.maker, offered.amount, offered.fee, How.Offer);
    }

    // Auctions

    /// @notice Hands a token over for an auction. The first bid starts the clock.
    function openAuction(address collection, uint256 id, uint96 reserve, uint32 length) external nonReentrant whileOpen {
        if (reserve == 0) revert BadPrice();
        if (length < LAST_MINUTES || length > 30 days) revert BadTime();
        // A collection that lies about its owners could otherwise wipe out a bid that is already here.
        if (auctions[collection][id].seller != address(0)) revert AuctionRunning();
        if (listings[collection][id].seller != address(0)) _unlist(collection, id);
        auctions[collection][id] = Auction(msg.sender, reserve, address(0), 0, 0, length, fee);
        _move(collection, id, msg.sender, address(this));
        emit AuctionOpened(collection, id, msg.sender, reserve, length);
    }

    /// @notice Bids the money sent along. The bidder before gets theirs back at once.
    function bid(address collection, uint256 id) external payable nonReentrant whileOpen {
        Auction storage auction = auctions[collection][id];
        uint96 amount = _coins();
        uint256 least = leastBid(collection, id);
        (address before, uint256 back) = (auction.bidder, auction.bid);
        if (before == address(0)) {
            auction.ends = uint48(block.timestamp + auction.length);
        } else if (block.timestamp >= auction.ends) {
            revert AuctionOver();
        } else if (auction.ends - block.timestamp < LAST_MINUTES) {
            auction.ends = uint48(block.timestamp + LAST_MINUTES);
        }
        if (amount < least) revert TooLow(least);
        (auction.bidder, auction.bid) = (msg.sender, amount);
        emit BidPlaced(collection, id, msg.sender, amount, auction.ends);
        _send(before, back);
    }

    /// @notice The smallest bid that counts now: the reserve, or five percent over the last bid.
    function leastBid(address collection, uint256 id) public view returns (uint256) {
        Auction storage auction = auctions[collection][id];
        if (auction.seller == address(0)) revert NoAuction();
        return auction.bidder == address(0) ? auction.reserve : auction.bid + Math.ceilDiv(uint256(auction.bid) * 5, 100);
    }

    /// @notice Gives the token to the winner and the money to the seller. Anyone may do this once the time is up.
    function settle(address collection, uint256 id) external nonReentrant {
        Auction memory auction = auctions[collection][id];
        if (auction.seller == address(0)) revert NoAuction();
        if (auction.bidder == address(0) || block.timestamp < auction.ends) revert AuctionRunning();
        delete auctions[collection][id];
        emit AuctionClosed(collection, id);
        _move(collection, id, address(this), auction.bidder);
        _pay(collection, id, auction.seller, auction.bidder, auction.bid, auction.fee, How.Auction);
    }

    /// @notice Gives the token back to its seller, as long as nobody has bid.
    function cancelAuction(address collection, uint256 id) external nonReentrant {
        Auction memory auction = auctions[collection][id];
        if (auction.seller != msg.sender) revert NotYours();
        if (auction.bidder != address(0)) revert AuctionRunning();
        delete auctions[collection][id];
        emit AuctionClosed(collection, id);
        _move(collection, id, address(this), msg.sender);
    }

    /// @notice If a won auction still cannot be settled after a week, because the collection refuses to move the token,
    /// the winner gets the money back. This never calls the collection.
    function returnBid(address collection, uint256 id) external nonReentrant {
        Auction storage auction = auctions[collection][id];
        (address bidder, uint256 back) = (auction.bidder, auction.bid);
        if (bidder == address(0)) revert NoAuction();
        if (block.timestamp < auction.ends + SETTLE_TIME) revert AuctionRunning();
        (auction.bidder, auction.bid, auction.ends) = (address(0), 0, 0);
        emit BidReturned(collection, id, bidder);
        _send(bidder, back);
    }

    // Money

    /// @notice What an artist gets from a sale at this price, never more than ten percent.
    function royaltyOf(address collection, uint256 id, uint256 price) public view returns (address artist, uint256 amount) {
        // Read by hand: a collection without royalties may answer with nothing at all, which a normal call cannot catch.
        (bool ok, bytes32 to, bytes32 wished) =
            LowLevelCall.staticcallReturn64Bytes(collection, abi.encodeCall(IERC2981.royaltyInfo, (id, price)));
        if (!ok || LowLevelCall.returnDataSize() < 64) return (address(0), 0);
        artist = address(uint160(uint256(to)));
        if (artist != address(0)) amount = Math.min(uint256(wished), price * MAX_ROYALTY / 10_000);
    }

    /// @notice Pays out money that could not be delivered the first time.
    function collect(address who) external nonReentrant {
        uint256 amount = owed[who];
        if (amount == 0) revert NothingOwed();
        owed[who] = 0;
        emit Collected(who, amount);
        if (!LowLevelCall.callNoReturn(who, amount, "")) revert CannotSend();
    }

    function _pay(address collection, uint256 id, address seller, address buyer, uint256 price, uint256 feeRate, How how)
        private
    {
        uint256 cut = price * feeRate / 10_000;
        (address artist, uint256 royalty) = royaltyOf(collection, id, price);
        emit Sold(collection, id, buyer, seller, price, cut, royalty, how);
        _send(treasury, cut);
        _send(artist, royalty);
        _send(seller, price - cut - royalty);
    }

    /// @dev A receiver that refuses money, or needs too much gas to take it, must not hold up a trade. Its share waits
    /// in `owed` instead.
    function _send(address to, uint256 amount) private {
        if (amount == 0) return;
        bool ok;
        assembly ("memory-safe") {
            ok := call(50000, to, amount, 0, 0, 0, 0)
        }
        if (ok) return;
        owed[to] += amount;
        emit Owed(to, amount);
    }

    function _coins() private view returns (uint96) {
        if (msg.value == 0 || msg.value > type(uint96).max) revert BadPrice();
        return uint96(msg.value);
    }

    // Tokens

    /// @dev Checks the owner before and after, because not every collection does it itself.
    function _move(address collection, uint256 id, address from, address to) private {
        IERC721 token = IERC721(collection);
        if (token.ownerOf(id) != from) revert NotYours();
        token.transferFrom(from, to, id);
        if (token.ownerOf(id) != to) revert NotMoved();
    }

    function _unlist(address collection, uint256 id) private {
        delete listings[collection][id];
        emit Unlisted(collection, id);
    }

    function _checkTime(uint256 until) private view {
        if (until <= block.timestamp || until > block.timestamp + MAX_TIME) revert BadTime();
    }

    // Owner

    /// @notice Sets the fee for new listings, offers and auctions. Those already open keep the fee they started with.
    function setFee(uint16 fee_) external onlyOwner {
        if (fee_ > MAX_FEE) revert BadFee();
        fee = fee_;
        emit FeeChanged(fee_);
    }

    function setTreasury(address treasury_) external onlyOwner {
        _setTreasury(treasury_);
    }

    /// @notice Stops new trades. Withdrawing, cancelling, settling and collecting always work.
    function setPaused(bool paused_) external onlyOwner {
        paused = paused_;
        emit PausedChanged(paused_);
    }

    function _setTreasury(address treasury_) private {
        if (treasury_ == address(0)) revert BadAddress();
        treasury = treasury_;
        emit TreasuryChanged(treasury_);
    }
}
