// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {LowLevelCall} from "@openzeppelin/contracts/utils/LowLevelCall.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Blob} from "./Blob.sol";
import {Market} from "./Market.sol";

/// @title Offers for several pieces of a collection
/// @notice An offer names a price for one piece and says how many are wanted. It is good for the whole collection, or
/// only for marked pieces, such as all those that share a trait. The money waits here until pieces come in, and whoever
/// made the offer can take back what is left at any time. Nobody else can touch it.
contract Offers is ReentrancyGuard {
    struct Wanted {
        address maker;
        uint96 price; // for one piece
        address collection;
        uint48 until;
        uint32 left;
        uint16 fee;
        address marks; // zero when any piece will do
    }

    struct Match {
        uint256 number;
        uint256 id;
    }

    uint256 public constant MOST = 100;

    Market public immutable market;

    mapping(uint256 number => Wanted) public offers;
    mapping(address who => uint256) public owed;
    uint256 public offerCount;

    /// @param marks One bit for each piece, the lowest bit of the first byte for number 0. Empty when any piece will do.
    event Asked(
        uint256 indexed number,
        address indexed collection,
        address indexed maker,
        uint256 price,
        uint256 count,
        uint256 until,
        bytes marks
    );
    event Matched(
        uint256 indexed number,
        address indexed collection,
        uint256 indexed id,
        address maker,
        address seller,
        uint256 price,
        uint256 fee,
        uint256 royalty
    );
    event Withdrawn(uint256 indexed number);
    event Owed(address indexed who, uint256 amount);
    event Collected(address indexed who, uint256 amount);

    error Paused();
    error BadPrice();
    error BadCount();
    error BadTime();
    error BadAddress();
    error NotYours();
    error NoOffer();
    error Expired();
    error WrongToken();
    error NothingSold();
    error NotMoved();
    error NothingOwed();
    error CannotSend();

    constructor(Market market_) {
        market = market_;
    }

    function ask(address collection, uint96 price, uint32 count, uint48 until, bytes calldata marks)
        external
        payable
        returns (uint256 number)
    {
        if (market.paused()) revert Paused();
        if (count == 0 || count > MOST) revert BadCount();
        if (price == 0 || msg.value != uint256(price) * count) revert BadPrice();
        if (until <= block.timestamp || until > block.timestamp + market.MAX_TIME()) revert BadTime();
        if (collection.code.length == 0) revert BadAddress();
        number = ++offerCount;
        address place = marks.length == 0 ? address(0) : Blob.write(marks);
        offers[number] = Wanted(msg.sender, price, collection, until, count, market.fee(), place);
        emit Asked(number, collection, msg.sender, price, count, until, marks);
    }

    /// @notice Takes back the money for the pieces that have not come in.
    function withdraw(uint256 number) external nonReentrant {
        Wanted memory wanted = offers[number];
        if (wanted.maker != msg.sender) revert NotYours();
        delete offers[number];
        emit Withdrawn(number);
        _send(msg.sender, uint256(wanted.price) * wanted.left);
    }

    /// @notice Sells one piece, or many at once. Of many, those that no longer fit an offer are left out.
    function sell(Match[] calldata matches) external nonReentrant {
        if (market.paused()) revert Paused();
        if (matches.length == 1) return _sell(msg.sender, matches[0]);
        uint256 sold;
        for (uint256 i; i < matches.length; ++i) {
            try this.sellFor(msg.sender, matches[i]) {
                ++sold;
            } catch {}
        }
        if (sold == 0) revert NothingSold();
    }

    /// @dev One piece of many. The contract calls this on itself so that a failure undoes only that piece.
    function sellFor(address seller, Match calldata piece) external {
        if (msg.sender != address(this)) revert NotYours();
        _sell(seller, piece);
    }

    /// @notice Whether an offer is good for this piece.
    function covers(uint256 number, uint256 id) public view returns (bool) {
        address place = offers[number].marks;
        if (place == address(0)) return true;
        if (id / 8 + 1 >= place.code.length) return false;
        uint256 eight;
        assembly ("memory-safe") {
            extcodecopy(place, 0, add(div(id, 8), 1), 1)
            eight := byte(0, mload(0))
        }
        return (eight >> (id % 8)) & 1 == 1;
    }

    /// @notice Pays out money that could not be delivered the first time.
    function collect(address who) external nonReentrant {
        uint256 amount = owed[who];
        if (amount == 0) revert NothingOwed();
        owed[who] = 0;
        emit Collected(who, amount);
        if (!LowLevelCall.callNoReturn(who, amount, "")) revert CannotSend();
    }

    function _sell(address seller, Match calldata piece) private {
        (uint256 number, uint256 id) = (piece.number, piece.id);
        Wanted memory wanted = offers[number];
        if (wanted.maker == address(0)) revert NoOffer();
        if (block.timestamp > wanted.until) revert Expired();
        if (!covers(number, id)) revert WrongToken();
        if (wanted.left == 1) delete offers[number];
        else offers[number].left = wanted.left - 1;

        _move(wanted.collection, id, seller, wanted.maker);
        uint256 cut = uint256(wanted.price) * wanted.fee / 10_000;
        (address artist, uint256 royalty) = market.royaltyOf(wanted.collection, id, wanted.price);
        emit Matched(number, wanted.collection, id, wanted.maker, seller, wanted.price, cut, royalty);
        _send(market.treasury(), cut);
        _send(artist, royalty);
        _send(seller, wanted.price - cut - royalty);
    }

    /// @dev Checks the owner before and after, because not every collection does it itself.
    function _move(address collection, uint256 id, address from, address to) private {
        IERC721 token = IERC721(collection);
        if (token.ownerOf(id) != from) revert NotYours();
        token.transferFrom(from, to, id);
        if (token.ownerOf(id) != to) revert NotMoved();
        // An old price in the market must not wait for the day the piece comes back to its seller.
        (address lister,,,) = market.listings(collection, id);
        if (lister == address(0) || lister == to) return;
        Market.Token[] memory tokens = new Market.Token[](1);
        tokens[0] = Market.Token(collection, id);
        market.unlist(tokens);
    }

    /// @dev A receiver that refuses money, or needs too much gas to take it, must not hold up a sale. Its share waits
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
}
