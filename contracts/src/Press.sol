// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {Collection} from "./Collection.sol";
import {Edition} from "./Edition.sol";

/// @title Where artists open editions
/// @notice Every edition is a small copy of one blueprint. The press keeps no rights over it.
contract Press {
    address public immutable blueprint;

    event Opened(
        address indexed edition,
        address indexed artist,
        Collection.Work work,
        address[] file,
        uint256 royalty,
        Edition.Terms terms,
        Edition.Early early,
        address guests
    );

    constructor(address market) {
        blueprint = address(new Edition(market));
    }

    function open(
        Collection.Work calldata work,
        bytes[] calldata file,
        uint96 royalty,
        Edition.Terms calldata terms,
        Edition.Early calldata early,
        bytes calldata invited
    ) external returns (Edition edition) {
        edition = Edition(Clones.clone(blueprint));
        (address[] memory parts, address guests) = edition.initialize(msg.sender, work, file, royalty, terms, early, invited);
        emit Opened(address(edition), msg.sender, work, parts, royalty, terms, early, guests);
    }
}
