// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {ERC2981} from "@openzeppelin/contracts/token/common/ERC2981.sol";
import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {Market} from "../src/Market.sol";

/// @dev An ordinary collection that knows nothing about the market.
contract Plain is ERC721("Plain", "PLN") {
    uint256 public totalSupply;

    function mint(address to) external returns (uint256 id) {
        id = ++totalSupply;
        _mint(to, id);
    }

    function burn(uint256 id) external {
        _burn(id);
    }
}

contract WithRoyalty is Plain, ERC2981 {
    function setRoyalty(address to, uint96 rate) external {
        _setDefaultRoyalty(to, rate);
    }

    function supportsInterface(bytes4 id) public view override(ERC721, ERC2981) returns (bool) {
        return super.supportsInterface(id);
    }
}

/// @dev Transfers can be switched off, as in a collection that is paused or was built to trap a bid.
contract Stuck is Plain {
    bool public frozen;

    function freeze(bool frozen_) external {
        frozen = frozen_;
    }

    function _update(address to, uint256 id, address auth) internal override returns (address) {
        require(!frozen, "frozen");
        return super._update(to, id, auth);
    }
}

/// @dev Says whatever suits it: every caller owns everything and no transfer ever happens.
contract Liar {
    address public holder;

    function setHolder(address holder_) external {
        holder = holder_;
    }

    function ownerOf(uint256) external view returns (address) {
        return holder;
    }

    function isApprovedForAll(address, address) external pure returns (bool) {
        return true;
    }

    function transferFrom(address, address, uint256) external {}
}

/// @dev Moves any token to anyone without looking at `from`, which the standard forbids.
contract Careless {
    mapping(uint256 => address) public ownerOf;

    function give(address to, uint256 id) external {
        ownerOf[id] = to;
    }

    function isApprovedForAll(address, address) external pure returns (bool) {
        return true;
    }

    function transferFrom(address, address to, uint256 id) external {
        ownerOf[id] = to;
    }
}

/// @dev Refuses money until told otherwise.
contract Picky {
    bool public open;

    function setOpen(bool open_) external {
        open = open_;
    }

    function run(address target, uint256 value, bytes calldata data) external payable returns (bytes memory result) {
        bool ok;
        (ok, result) = target.call{value: value}(data);
        if (!ok) {
            assembly {
                revert(add(result, 32), mload(result))
            }
        }
    }

    receive() external payable {
        require(open, "closed");
    }
}

/// @dev Tries to trade again while it is being paid.
contract Greedy {
    Market public immutable market;
    bytes public next;
    bool public tried;
    bool public worked;

    constructor(Market market_) {
        market = market_;
    }

    function plan(bytes calldata next_) external {
        next = next_;
    }

    function run(address target, uint256 value, bytes calldata data) external payable {
        (bool ok, bytes memory result) = target.call{value: value}(data);
        if (!ok) {
            assembly {
                revert(add(result, 32), mload(result))
            }
        }
    }

    receive() external payable {
        if (next.length == 0) return;
        bytes memory data = next;
        tried = true;
        (worked,) = address(market).call(data);
    }
}
