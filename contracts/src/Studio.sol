// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {Collection} from "./Collection.sol";

/// @title Where artists open their collections
/// @notice Every collection is a small copy of one blueprint. The studio keeps no rights over it.
contract Studio {
    address public immutable blueprint;

    event Created(address indexed collection, address indexed artist, Collection.Details details);

    constructor(address market) {
        blueprint = address(new Collection(market));
    }

    function create(Collection.Details calldata details) external returns (Collection collection) {
        collection = _copy(details);
        collection.initialize(msg.sender, msg.sender, details);
    }

    /// @notice Opens a collection and mints its first piece in one transaction.
    function createAndMint(
        Collection.Details calldata details,
        Collection.Work calldata work,
        bytes[] calldata file
    ) external returns (Collection collection) {
        collection = _copy(details);
        collection.initialize(address(this), msg.sender, details);
        collection.mint(msg.sender, work, file);
        collection.transferOwnership(msg.sender);
    }

    function _copy(Collection.Details calldata details) private returns (Collection collection) {
        collection = Collection(Clones.clone(blueprint));
        emit Created(address(collection), msg.sender, details);
    }
}
