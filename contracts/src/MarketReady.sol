// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";

/// @notice Tokens the market may move for their holder without an approval first, so selling takes one transaction.
/// The market only does so when the holder lists, accepts or auctions. A holder who does not want this takes the
/// approval back with `setApprovalForAll(market, false)`, as with any other operator.
abstract contract MarketReady is ERC721 {
    address public immutable market;

    mapping(address holder => bool) private _refused;

    constructor(address market_) {
        market = market_;
    }

    function isApprovedForAll(address holder, address operator) public view virtual override returns (bool) {
        return operator == market ? !_refused[holder] : super.isApprovedForAll(holder, operator);
    }

    function _setApprovalForAll(address holder, address operator, bool approved) internal virtual override {
        super._setApprovalForAll(holder, operator, approved);
        if (operator == market) _refused[holder] = !approved;
    }
}
