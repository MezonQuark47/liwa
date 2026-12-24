// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

/// @notice Keeps a file as the code of a contract, which costs far less than storage.
library Blob {
    uint256 internal constant MAX_SIZE = 24_575;

    error TooLarge(uint256 size);
    error NotStored();

    function write(bytes memory data) internal returns (address place) {
        if (data.length > MAX_SIZE) revert TooLarge(data.length);
        // The first eleven bytes return everything after them. The stored code starts with STOP, so calling it does nothing.
        bytes memory code = abi.encodePacked(hex"600b5981380380925939f300", data);
        assembly ("memory-safe") {
            place := create(0, add(code, 32), mload(code))
        }
        if (place == address(0)) revert NotStored();
    }

    function read(address place) internal view returns (bytes memory data) {
        uint256 size = place.code.length;
        if (size == 0) revert NotStored();
        data = new bytes(size - 1);
        assembly ("memory-safe") {
            extcodecopy(place, add(data, 32), 1, sub(size, 1))
        }
    }

    /// @notice A file that was too large for one contract, put together again.
    function join(address[] memory parts) internal view returns (bytes memory data) {
        uint256 size;
        for (uint256 i; i < parts.length; ++i) {
            if (parts[i].code.length == 0) revert NotStored();
            size += parts[i].code.length - 1;
        }
        data = new bytes(size);
        uint256 done;
        for (uint256 i; i < parts.length; ++i) {
            address place = parts[i];
            size = place.code.length - 1;
            assembly ("memory-safe") {
                extcodecopy(place, add(add(data, 32), done), 1, size)
            }
            done += size;
        }
    }
}
