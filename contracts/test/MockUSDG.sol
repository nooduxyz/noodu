// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// Six decimals and the powers the issuer of the real USDG has: pause, freeze, wipe. For tests only.
contract MockUSDG is ERC20("Mock Global Dollar", "USDG") {
    bool public paused;
    mapping(address => bool) public frozen;

    error ContractPaused();
    error Frozen();

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 a) external {
        _mint(to, a);
    }

    function setPaused(bool p) external {
        paused = p;
    }

    function setFrozen(address a, bool f) external {
        frozen[a] = f;
    }

    function wipe(address a) external {
        frozen[a] = false;
        _burn(a, balanceOf(a));
        frozen[a] = true;
    }

    function _update(address from, address to, uint256 a) internal override {
        if (paused) revert ContractPaused();
        if (frozen[from] || frozen[to]) revert Frozen();
        super._update(from, to, a);
    }
}
