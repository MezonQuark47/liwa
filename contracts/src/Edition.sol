// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {ERC2981} from "@openzeppelin/contracts/token/common/ERC2981.sol";
import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {LowLevelCall} from "@openzeppelin/contracts/utils/LowLevelCall.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {Base64Pairs} from "./Base64Pairs.sol";
import {Blob} from "./Blob.sol";
import {Collection} from "./Collection.sol";
import {Market} from "./Market.sol";
import {MarketReady} from "./MarketReady.sol";

/// @title One picture in many numbered copies
/// @notice The artist sets the terms when the edition opens. Nobody can change them afterwards, the artist can only end
/// it early. A copy is paid for as it is minted, and the money goes to the artist at once.
contract Edition is MarketReady, ERC2981, Ownable, Initializable {
    using Strings for uint256;
    using Strings for string;

    struct Terms {
        uint96 price;
        uint48 from;
        uint48 until; // zero when only the last copy ends it
        uint32 copies; // zero when only the time ends it
        uint32 each; // the most for one address, zero for no limit
    }

    /// @dev Invited addresses may start before the others, with a price and a limit of their own.
    struct Early {
        uint96 price;
        uint48 from;
        uint32 each;
    }

    uint96 public constant MAX_ROYALTY = 1000;
    uint256 public constant AT_ONCE = 20;

    Terms public terms;
    Early public early;
    /// @notice Where the invited addresses are kept, twenty bytes each.
    address public guests;
    uint16 public fee;
    uint256 public totalSupply;
    mapping(address who => uint256) public taken;

    address private _work;

    event Taken(address indexed who, uint256 first, uint256 count, uint256 paid);
    event Closed();

    error BadTerms();
    error BadCount();
    error WrongPrice();
    error NotYet();
    error Over();
    error NotEnoughLeft();
    error EnoughForOne();
    error RoyaltyTooHigh();
    error Paused();
    error CannotSend();

    /// @dev Only the blueprint runs this. It is over before it began, so nobody can take copies of it.
    constructor(address market_) ERC721("", "") MarketReady(market_) Ownable(msg.sender) {
        _disableInitializers();
        terms.until = 1;
    }

    /// @param file The picture in parts of up to 24,575 bytes, or empty when `work.image` is a link.
    /// @param invited The addresses that may start early, one after the other, or nothing.
    function initialize(
        address artist,
        Collection.Work calldata work,
        bytes[] calldata file,
        uint96 royalty,
        Terms calldata terms_,
        Early calldata early_,
        bytes calldata invited
    ) external initializer returns (address[] memory parts, address list) {
        if (terms_.copies == 0 && terms_.until == 0) revert BadTerms();
        if (terms_.until != 0 && (terms_.until <= terms_.from || terms_.until <= block.timestamp)) revert BadTerms();
        if (invited.length > 0) {
            if (invited.length % 20 != 0 || terms_.from <= block.timestamp || early_.from >= terms_.from) revert BadTerms();
            early = early_;
            guests = list = Blob.write(invited);
        }
        terms = terms_;
        fee = Market(market).fee();

        parts = new address[](file.length);
        for (uint256 i; i < file.length; ++i) {
            parts[i] = Blob.write(file[i]);
        }
        _work = Blob.write(abi.encode(work, parts));
        _transferOwnership(artist);
        _setRoyalty(artist, royalty);
    }

    /// @notice Mints copies for the money sent along.
    /// @param seat Where the caller stands on the list of the invited. It only matters before the others may start.
    function take(uint256 count, uint256 seat) external payable {
        if (Market(market).paused()) revert Paused();
        if (owner() == address(0) || (terms.until != 0 && block.timestamp >= terms.until)) revert Over();
        (uint256 price, uint256 most) = (terms.price, terms.each);
        if (block.timestamp < terms.from) {
            if (!isInvited(msg.sender, seat) || block.timestamp < early.from) revert NotYet();
            (price, most) = (early.price, early.each);
        }
        if (count == 0 || count > AT_ONCE) revert BadCount();
        if (msg.value != price * count) revert WrongPrice();
        uint256 id = totalSupply;
        if (terms.copies != 0 && id + count > terms.copies) revert NotEnoughLeft();
        taken[msg.sender] += count;
        if (most != 0 && taken[msg.sender] > most) revert EnoughForOne();

        totalSupply = id + count;
        emit Taken(msg.sender, id + 1, count, msg.value);
        for (uint256 i; i < count; ++i) {
            _mint(msg.sender, ++id);
        }
        _send(Market(market).treasury(), msg.value * fee / 10_000);
        // All that is left, so that money which could not be delivered before gets another chance.
        _send(owner(), address(this).balance);
    }

    function isInvited(address who, uint256 seat) public view returns (bool) {
        address list = guests;
        if (list == address(0) || seat >= list.code.length / 20) return false;
        address guest;
        assembly ("memory-safe") {
            extcodecopy(list, 0, add(mul(seat, 20), 1), 20)
            guest := shr(96, mload(0))
        }
        return guest == who;
    }

    /// @notice Pays the artist what could not be delivered at the time.
    function collect() external {
        if (owner() == address(0) || !LowLevelCall.callNoReturn(owner(), address(this).balance, "")) revert CannotSend();
    }

    /// @notice Ends the edition. There will never be more copies than there are now.
    function close() external onlyOwner {
        terms.until = uint48(block.timestamp);
        emit Closed();
    }

    function setRoyalty(address artist, uint96 royalty) external onlyOwner {
        _setRoyalty(artist, royalty);
    }

    function name() public view override returns (string memory) {
        (Collection.Work memory work,) = _read();
        return work.name;
    }

    function symbol() public pure override returns (string memory) {
        return "EDITION";
    }

    function tokenURI(uint256 id) public view override returns (string memory) {
        _requireOwned(id);
        return _tell(string.concat(" #", id.toString()));
    }

    /// @notice ERC-7572: what the edition says about itself.
    function contractURI() external view returns (string memory) {
        return _tell("");
    }

    function supportsInterface(bytes4 id) public view override(ERC721, ERC2981) returns (bool) {
        return super.supportsInterface(id);
    }

    function _setRoyalty(address artist, uint96 royalty) private {
        if (royalty > MAX_ROYALTY) revert RoyaltyTooHigh();
        _setDefaultRoyalty(artist, royalty);
    }

    function _read() private view returns (Collection.Work memory, address[] memory) {
        return abi.decode(Blob.read(_work), (Collection.Work, address[]));
    }

    function _tell(string memory number) private view returns (string memory) {
        (Collection.Work memory work, address[] memory parts) = _read();
        (string memory image, string memory file) = (work.image.escapeJSON(), "");
        if (parts.length > 0) (image, file) = (string.concat("data:", image, ";base64,"), Base64Pairs.encode(Blob.join(parts)));
        string memory traits;
        for (uint256 i; i < work.traits.length; ++i) {
            traits = string.concat(
                traits, i == 0 ? "{" : ",{", _field("trait_type", work.traits[i].name), ",", _field("value", work.traits[i].value), "}"
            );
        }
        string memory json = string.concat(
            "{", _field("name", string.concat(work.name, number)), ",", _field("description", work.about), ',"attributes":[', traits
        );
        return string.concat("data:application/json;base64,", Base64Pairs.encode(bytes(string.concat(json, '],"image":"', image, file, '"}'))));
    }

    function _field(string memory key, string memory value) private pure returns (string memory) {
        return string.concat('"', key, '":"', value.escapeJSON(), '"');
    }

    /// @dev An address that refuses money must not stop others from taking a copy. What it refuses stays here.
    function _send(address to, uint256 amount) private {
        if (amount == 0) return;
        assembly ("memory-safe") {
            pop(call(50000, to, amount, 0, 0, 0, 0))
        }
    }
}
