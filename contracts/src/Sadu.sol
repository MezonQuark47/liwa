// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {Base64Pairs} from "./Base64Pairs.sol";
import {MarketReady} from "./MarketReady.sol";

/// @title Sadu
/// @notice One thousand weavings in the manner of al-sadu, the striped cloth of Bedouin tents. Each one is drawn by this
/// contract from a single number, 97 threads wide and 96 rows long, and needs no file anywhere else. Weaving is free.
contract Sadu is MarketReady {
    using Strings for uint256;

    /// @dev The cloth on the loom: what is written so far, and what is left of the number that decides everything.
    struct Cloth {
        bytes text;
        uint256 length;
        uint256 luck;
        uint256 palette;
        uint256 first;
        uint256 second;
        uint256 bands;
    }

    uint256 public constant LIMIT = 1000;
    uint256 public constant EACH = 3;

    uint256 private constant ROWS = 96;

    // Places in a palette
    uint256 private constant GROUND = 0;
    uint256 private constant DARK = 1;
    uint256 private constant LIGHT = 2;
    uint256 private constant ACCENT = 3;
    uint256 private constant SECOND = 4;

    bytes private constant PALETTES = hex"9b1f1b160f0df1e4cde0702c5a1512" // Madder
        hex"c2541d1d1410f3e6cfe9a13b7a1f16" // Henna
        hex"223a860c1027f0e8d8d8613f6f8fd0" // Indigo
        hex"dc9a1c22160cf6ead0d0452a8a5a14" // Saffron
        hex"e6dccb2b2523fbf6ecc39a669aa3a6" // Pearl
        hex"1b2350070814e8dcc4e2a14446569f" // Night
        hex"55652f171a0ff0e7d1d2743a94a45c" // Ghaf
        hex"157a800a1f26f2ead9ee7d436cc0b9" // Gulf
        hex"5a2f1d140b08efe0c8c9602f96643f" // Date
        hex"c4485a2a0f18f7e9dcf0a98f7d1f3a"; // Rose

    /// @dev Sixteen rows of nine threads. The figures are symmetric, so the other eight threads mirror the first.
    bytes private constant FIGURES = hex"038e48e9d518b426110080c02030080c0e0f" // Palm
        hex"0000406070686466676799c66190681c0601" // Diamond
        hex"003fd00aa552a954ff7faa954aa55201fe00" // Comb
        hex"000040283319dc7e1f7f87c7e7731a0c0201" // Star
        hex"0020586e379bfcfe3f0f83c0e070786c2200" // Falcon
        hex"003c122815ca25f2013f805f2895ca0522f0" // Ram
        hex"2222112471fa1cfe873fa1cfe0f0380c0c03" // Scorpion
        hex"000000e1c1898d8e8f6398c621c038000000" // Eye
        hex"0000406050484c4a4949a9552ab552a9fe00" // Tent
        hex"7f9fc7e1f0781c06010080c0e0f0f8fcfeff"; // Hourglass

    uint256 public totalSupply;
    mapping(address weaver => uint256) public woven;
    mapping(uint256 id => bytes32) public seeds;

    event Woven(uint256 indexed id, address indexed weaver, bytes32 seed);

    error AllWoven();
    error EnoughForOne();

    constructor(address market_) ERC721("Sadu", "SADU") MarketReady(market_) {}

    function weave() external returns (uint256 id) {
        if (totalSupply == LIMIT) revert AllWoven();
        if (woven[msg.sender]++ == EACH) revert EnoughForOne();
        id = ++totalSupply;
        bytes32 seed = keccak256(abi.encode(blockhash(block.number - 1), msg.sender, id));
        seeds[id] = seed;
        _mint(msg.sender, id);
        emit Woven(id, msg.sender, seed);
    }

    /// @notice The cloth for any number, woven or not.
    function draw(bytes32 seed) external pure returns (string memory) {
        return string(_weave(seed).text);
    }

    function tokenURI(uint256 id) public view override returns (string memory) {
        _requireOwned(id);
        Cloth memory cloth = _weave(seeds[id]);
        string[10] memory palettes =
            ["Madder", "Henna", "Indigo", "Saffron", "Pearl", "Night", "Ghaf", "Gulf", "Date", "Rose"];
        string[10] memory figures =
            ["Palm", "Diamond", "Comb", "Star", "Falcon", "Ram", "Scorpion", "Eye", "Tent", "Hourglass"];
        string memory about = string.concat(
            '{"name":"Sadu #',
            id.toString(),
            '","description":"A weaving in the manner of al-sadu, drawn thread by thread by the contract itself.","attributes":[',
            _trait("Palette", palettes[cloth.palette]),
            _trait("Figure", figures[cloth.first]),
            _trait("Second figure", cloth.first == cloth.second ? "None" : figures[cloth.second])
        );
        return string.concat(
            "data:application/json;base64,",
            Base64Pairs.encode(
                bytes(
                    string.concat(
                        about,
                        '{"trait_type":"Bands","value":"',
                        cloth.bands.toString(),
                        '"}],"image":"data:image/svg+xml;base64,',
                        Base64Pairs.encode(cloth.text),
                        '"}'
                    )
                )
            )
        );
    }

    function contractURI() external pure returns (string memory) {
        return
        "data:application/json;utf8,{\"name\":\"Sadu\",\"symbol\":\"SADU\",\"description\":\"One thousand weavings in the manner of al-sadu, the striped cloth of Bedouin tents. The contract draws every thread itself, and weaving one is free.\"}";
    }

    function _trait(string memory name, string memory value) private pure returns (string memory) {
        return string.concat('{"trait_type":"', name, '","value":"', value, '"},');
    }

    function _weave(bytes32 seed) private pure returns (Cloth memory cloth) {
        cloth.text = new bytes(24_000);
        cloth.luck = uint256(seed);
        cloth.palette = _roll(cloth, 10);
        cloth.first = _roll(cloth, 10);
        cloth.second = _roll(cloth, 10);
        _add(
            cloth,
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 97 96" preserveAspectRatio="xMidYMid slice"><defs><pattern id="t" width="1" height="2" patternUnits="userSpaceOnUse"><path fill="#000" fill-opacity=".34" d="M0 0h.14v2H0zM.86 0H1v2H.86z"/><path fill="#fff" fill-opacity=".16" d="M.32 0h.26v2H.32z"/><path fill="#000" fill-opacity=".22" d="M.1 .84h.8v.2h-.8zM.1 1.86h.8v.14h-.8z"/></pattern></defs><g shape-rendering="crispEdges"><g id="s">'
        );
        _sides(cloth);
        _add(cloth, '</g><use href="#s" transform="matrix(-1 0 0 1 97 0)"/>');
        _middle(cloth);
        _add(cloth, '</g><rect width="97" height="96" fill="url(#t)"/></svg>');
        (bytes memory text, uint256 length) = (cloth.text, cloth.length);
        assembly ("memory-safe") {
            mstore(text, length)
        }
    }

    /// @dev Bands from the middle outwards, a figured one and a plain one in turn, with a single thread between them.
    function _sides(Cloth memory cloth) private pure {
        uint256 x = 35;
        while (x > 4) {
            bool plain = cloth.bands % 2 == 1;
            uint256 kind = plain ? 5 : _roll(cloth, 5);
            uint256 wide = plain ? 2 + _roll(cloth, 5) : uint8(bytes5(0x0608070508)[kind]);
            if (wide > x) break;
            x -= wide;
            ++cloth.bands;
            uint256 pick = _roll(cloth, 4);
            uint256 ground = plain
                ? (pick == 1 ? ACCENT : pick == 3 ? SECOND : GROUND)
                : (pick == 1 ? SECOND : pick == 2 ? GROUND : DARK);
            _stripe(cloth, ground, x, wide);
            if (!plain) {
                pick = _roll(cloth, 3);
                _begin(cloth, pick != 1 ? LIGHT : ground == DARK ? ACCENT : DARK);
                _figured(cloth, kind, x + 1);
                _add(cloth, '"/>');
            }
            if (x > 0) _stripe(cloth, ground == DARK ? LIGHT : DARK, --x, 1);
        }
        if (x > 0) _stripe(cloth, GROUND, 0, x);
    }

    function _figured(Cloth memory cloth, uint256 kind, uint256 x) private pure {
        if (kind == 0) {
            for (uint256 y; y < ROWS; y += 8) {
                _threads(cloth, x, y, 4, 2);
                _threads(cloth, x, y + 2, 2, 2);
                _threads(cloth, x + 2, y + 6, 2, 2);
            }
        } else if (kind == 1) {
            for (uint256 y; y < ROWS; y += 12) {
                for (uint256 k; k < 6; ++k) {
                    _threads(cloth, x, y + k, k + 1, 1);
                    _threads(cloth, x, y + 11 - k, k + 1, 1);
                }
            }
        } else if (kind == 2) {
            for (uint256 y; y < ROWS; y += 6) {
                for (uint256 k; k < 5; ++k) {
                    _threads(cloth, x + k, y + (k < 3 ? k : 4 - k), 1, 3);
                }
            }
        } else if (kind == 3) {
            for (uint256 y; y < ROWS; y += 4) {
                _threads(cloth, x, y, 3, 2);
            }
        } else {
            for (uint256 y; y < ROWS; y += 12) {
                for (uint256 k; k < 6; ++k) {
                    _threads(cloth, x + k, y + k, 1, 3);
                    _threads(cloth, x + 5 - k, y + 6 + k, 1, 3);
                }
            }
        }
    }

    /// @dev Six figures down the middle, two of them in the accent colour.
    function _middle(Cloth memory cloth) private pure {
        _stripe(cloth, LIGHT, 35, 27);
        _stripe(cloth, DARK, 36, 25);
        (uint256 order, uint256 odd) = (_roll(cloth, 3), _roll(cloth, 3));
        if (order == 0) cloth.second = cloth.first;
        for (uint256 i; i < 6; ++i) {
            bool other = order == 1 ? i % 2 == 1 : i / 2 == 1;
            _begin(cloth, i % 3 == odd ? ACCENT : LIGHT);
            _figure(cloth, other ? cloth.second : cloth.first, i * 16);
            _add(cloth, '"/>');
        }
    }

    function _figure(Cloth memory cloth, uint256 figure, uint256 top) private pure {
        uint256 bits;
        for (uint256 i; i < 18; ++i) {
            bits = bits << 8 | uint8(FIGURES[figure * 18 + i]);
        }
        for (uint256 y; y < 16; ++y) {
            uint256 half = bits >> (15 - y) * 9 & 0x1ff;
            uint256 run;
            for (uint256 x; x <= 17; ++x) {
                // Thread 8 is the middle one, 9 to 16 repeat 7 to 0, and 17 lies outside and ends the last run.
                bool set = x < 17 && half >> (x < 9 ? 8 - x : x - 8) & 1 == 1;
                if (set) {
                    ++run;
                } else if (run > 0) {
                    _threads(cloth, 40 + x - run, top + y, run, 1);
                    run = 0;
                }
            }
        }
    }

    function _stripe(Cloth memory cloth, uint256 color, uint256 x, uint256 wide) private pure {
        _begin(cloth, color);
        _threads(cloth, x, 0, wide, ROWS);
        _add(cloth, '"/>');
    }

    function _begin(Cloth memory cloth, uint256 color) private pure {
        uint256 i = (cloth.palette * 5 + color) * 3;
        uint256 rgb = uint256(uint8(PALETTES[i])) << 16 | uint256(uint8(PALETTES[i + 1])) << 8 | uint8(PALETTES[i + 2]);
        _add(cloth, '<path fill="#');
        bytes memory hexed = bytes(rgb.toHexString(3));
        _add(cloth, bytes.concat(hexed[2], hexed[3], hexed[4], hexed[5], hexed[6], hexed[7]));
        _add(cloth, '" d="');
    }

    function _threads(Cloth memory cloth, uint256 x, uint256 y, uint256 wide, uint256 high) private pure {
        bytes memory w = bytes(wide.toString());
        _add(cloth, abi.encodePacked("M", x.toString(), " ", y.toString(), "h", w, "v", high.toString(), "h-", w, "z"));
    }

    function _add(Cloth memory cloth, bytes memory more) private pure {
        (bytes memory text, uint256 length) = (cloth.text, cloth.length);
        cloth.length = length + more.length;
        assert(cloth.length <= text.length);
        assembly ("memory-safe") {
            mcopy(add(add(text, 32), length), add(more, 32), mload(more))
        }
    }

    function _roll(Cloth memory cloth, uint256 sides) private pure returns (uint256 number) {
        number = cloth.luck % sides;
        cloth.luck /= sides;
    }
}
