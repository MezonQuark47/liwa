// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {ERC2981} from "@openzeppelin/contracts/token/common/ERC2981.sol";
import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {Base64Pairs} from "./Base64Pairs.sol";
import {Blob} from "./Blob.sol";
import {MarketReady} from "./MarketReady.sol";

/// @title One artist's collection
/// @notice A piece is minted with its text, traits and picture, and none of them can be changed afterwards. The picture
/// is a link, or a file kept on the chain itself. A large set made elsewhere can use a folder of JSON files instead.
contract Collection is MarketReady, ERC2981, Ownable, Initializable {
    using Strings for uint256;
    using Strings for string;

    struct Details {
        string name;
        string symbol;
        string about;
        string cover;
        string folder;
        uint96 royalty;
    }

    struct Trait {
        string name;
        string value;
    }

    struct Work {
        string name;
        string about;
        string image; // a link, or the type of the file that comes with it, such as image/webp
        Trait[] traits;
    }

    uint96 public constant MAX_ROYALTY = 1000;

    uint256 public totalSupply;
    string public folder;

    address private _details;
    mapping(uint256 id => address) private _works;

    event Minted(uint256 indexed id, Work work, address[] file);
    event FolderChanged(string folder);
    /// @dev ERC-4906: tells explorers and wallets to read the metadata again.
    event BatchMetadataUpdate(uint256 fromTokenId, uint256 toTokenId);

    error RoyaltyTooHigh();
    error NoFolder();

    /// @dev Only the blueprint runs this. Copies get their name from `initialize`.
    constructor(address market_) ERC721("", "") MarketReady(market_) Ownable(msg.sender) {
        _disableInitializers();
    }

    function initialize(address owner, address artist, Details calldata details) external initializer {
        _transferOwnership(owner);
        _details = Blob.write(abi.encode(details));
        folder = details.folder;
        _setRoyalty(artist, details.royalty);
    }

    /// @param file The picture in parts of up to 24,575 bytes, or empty when `work.image` is a link.
    function mint(address to, Work calldata work, bytes[] calldata file) external onlyOwner returns (uint256 id) {
        address[] memory parts = new address[](file.length);
        for (uint256 i; i < file.length; ++i) {
            parts[i] = Blob.write(file[i]);
        }
        id = ++totalSupply;
        _works[id] = Blob.write(abi.encode(work, parts));
        _mint(to, id);
        emit Minted(id, work, parts);
    }

    /// @notice Mints pieces that are described by the files 1.json, 2.json and so on in the collection's folder.
    function mintFromFolder(address to, uint256 count) external onlyOwner {
        if (bytes(folder).length == 0) revert NoFolder();
        uint256 id = totalSupply;
        totalSupply = id + count;
        for (uint256 i; i < count; ++i) {
            _mint(to, ++id);
        }
    }

    function setFolder(string calldata folder_) external onlyOwner {
        folder = folder_;
        emit FolderChanged(folder_);
        emit BatchMetadataUpdate(1, type(uint256).max);
    }

    function setRoyalty(address artist, uint96 royalty) external onlyOwner {
        _setRoyalty(artist, royalty);
    }

    function name() public view override returns (string memory) {
        return _read().name;
    }

    function symbol() public view override returns (string memory) {
        return _read().symbol;
    }

    function tokenURI(uint256 id) public view override returns (string memory) {
        _requireOwned(id);
        address place = _works[id];
        if (place == address(0)) return string.concat(folder, id.toString(), ".json");
        (Work memory work, address[] memory parts) = abi.decode(Blob.read(place), (Work, address[]));
        (string memory image, string memory file) = (work.image.escapeJSON(), "");
        // The encoded file needs no escaping. Looking at each of its letters would take more gas than a node gives to a question.
        if (parts.length > 0) (image, file) = (string.concat("data:", image, ";base64,"), Base64Pairs.encode(Blob.join(parts)));
        return _json(
            string.concat(
                "{",
                _field("name", work.name),
                ",",
                _field("description", work.about),
                ',"attributes":[',
                _attributes(work.traits),
                '],"image":"',
                image,
                file,
                '"}'
            )
        );
    }

    /// @notice ERC-7572: what the collection says about itself.
    function contractURI() external view returns (string memory) {
        Details memory details = _read();
        return _json(
            string.concat(
                "{",
                _field("name", details.name),
                ",",
                _field("symbol", details.symbol),
                ",",
                _field("description", details.about),
                ",",
                _field("image", details.cover),
                "}"
            )
        );
    }

    function supportsInterface(bytes4 id) public view override(ERC721, ERC2981) returns (bool) {
        return id == 0x49064906 || super.supportsInterface(id);
    }

    function _setRoyalty(address artist, uint96 royalty) private {
        if (royalty > MAX_ROYALTY) revert RoyaltyTooHigh();
        _setDefaultRoyalty(artist, royalty);
    }

    function _read() private view returns (Details memory) {
        return abi.decode(Blob.read(_details), (Details));
    }

    function _attributes(Trait[] memory traits) private pure returns (string memory all) {
        for (uint256 i; i < traits.length; ++i) {
            all = string.concat(
                all, i == 0 ? "{" : ",{", _field("trait_type", traits[i].name), ",", _field("value", traits[i].value), "}"
            );
        }
    }

    function _field(string memory key, string memory value) private pure returns (string memory) {
        return string.concat('"', key, '":"', value.escapeJSON(), '"');
    }

    function _json(string memory text) private pure returns (string memory) {
        return string.concat("data:application/json;base64,", Base64Pairs.encode(bytes(text)));
    }
}
