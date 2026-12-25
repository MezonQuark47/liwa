// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

/// @title Names instead of addresses
/// @notice Anybody can take one name, for free, and say a few words about themselves. A name is all Latin or all Arabic.
/// Names that read alike, such as Liwa, LIWA and l1wa, count as the same one, so that nobody can pass for somebody else.
contract Names {
    mapping(address who => string) public nameOf;
    mapping(string key => address) private _holders;

    /// @param collection The contract of a piece they chose as their picture, and its number. Whoever shows it should
    /// check that it is still theirs.
    event Named(address indexed who, string name, string about, string link, address collection, uint256 id);

    error BadName();
    error NameTaken();
    error TooLong();

    /// @notice Sets everything at once. An empty name gives the old one back.
    function introduce(string calldata name, string calldata about, string calldata link, address collection, uint256 id) external {
        if (bytes(about).length > 600 || bytes(link).length > 200) revert TooLong();
        string memory old = nameOf[msg.sender];
        if (bytes(old).length > 0) delete _holders[keyOf(old)];
        if (bytes(name).length > 0) {
            string memory key = keyOf(name);
            if (_holders[key] != address(0)) revert NameTaken();
            _holders[key] = msg.sender;
        }
        nameOf[msg.sender] = name;
        emit Named(msg.sender, name, about, link, collection, id);
    }

    /// @notice Who has this name, or one that reads like it.
    function holderOf(string calldata name) external view returns (address) {
        return _holders[keyOf(name)];
    }

    /// @notice What is left of a name when capitals, gaps and look-alikes are taken out.
    function keyOf(string memory name) public pure returns (string memory key) {
        bytes memory from = bytes(name);
        bytes memory to = new bytes(from.length);
        uint256 size;
        uint256 letters;
        bool latin;
        bool arabic;
        bool gap = true;
        for (uint256 i; i < from.length; ++i) {
            uint8 c = uint8(from[i]);
            if (c == 0x20 || c == 0x2d || c == 0x2e || c == 0x27) {
                // A space, hyphen, dot or apostrophe stands between two letters, never next to another one.
                if (gap) revert BadName();
                gap = true;
                continue;
            }
            gap = false;
            ++letters;
            if (c < 0x80) {
                to[size++] = bytes1(_latin(c));
                latin = true;
                continue;
            }
            if (++i == from.length) revert BadName();
            uint256 pair = _arabic(uint256(c) << 8 | uint8(from[i]));
            to[size++] = bytes1(uint8(pair >> 8));
            to[size++] = bytes1(uint8(pair));
            arabic = true;
        }
        // Next to Latin letters an alef looks like an l.
        if (gap || letters < 2 || letters > 30 || (latin && arabic)) revert BadName();
        // Nobody may be called like an address.
        if (from[0] == "0" && (from[1] == "x" || from[1] == "X")) revert BadName();
        assembly ("memory-safe") {
            mstore(to, size)
        }
        return string(to);
    }

    function _latin(uint8 c) private pure returns (uint8) {
        if (c >= 0x41 && c <= 0x5a) c += 0x20;
        if (c == 0x69 || c == 0x31) return 0x6c; // i, 1 and l
        if (c == 0x30) return 0x6f; // 0 and o
        if ((c >= 0x61 && c <= 0x7a) || (c >= 0x32 && c <= 0x39)) return c;
        revert BadName();
    }

    /// @dev The letters from hamza to yeh as they stand in UTF-8, without the one that only stretches a word.
    function _arabic(uint256 pair) private pure returns (uint256) {
        if (pair == 0xd8a2 || pair == 0xd8a3 || pair == 0xd8a5) return 0xd8a7; // every alef
        if (pair == 0xd8a9) return 0xd987; // teh marbuta and heh
        if (pair == 0xd989) return 0xd98a; // alef maksura and yeh
        if ((pair >= 0xd8a1 && pair <= 0xd8ba) || (pair >= 0xd981 && pair <= 0xd98a)) return pair;
        revert BadName();
    }
}
