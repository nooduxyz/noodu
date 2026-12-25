// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {NooduPool, IHonkVerifier} from "../src/NooduPool.sol";
import {NooduTransferVerifier} from "../src/verifiers/NooduTransferVerifier.sol";
import {NooduPayoutVerifier} from "../src/verifiers/NooduPayoutVerifier.sol";

interface IRealUSDG is IERC20 {
    function symbol() external view returns (string memory);
    function decimals() external view returns (uint8);
    function defaultAdmin() external view returns (address);
    function grantRole(bytes32 role, address account) external;
    function pause() external;
    function unpause() external;
    function freeze(address a) external;
    function unfreeze(address a) external;
    function wipeFrozenAddress(address a) external;
}

/// State of Robinhood Chain with the real USDG, and the same real proofs as the unit tests. Nothing here touches the public network.
///   node scripts/rpc-relay.mjs 49411
///   FORK=true forge test --match-contract NooduFork --fork-url http://127.0.0.1:49411
contract NooduForkTest is Test {
    IRealUSDG constant USDG = IRealUSDG(0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168);
    address constant HOLDER = 0x9D53d5E3bd5E8d4Cbfa6DB1ca238AEA02E651010; // a lending market holding USDG
    bytes32 constant PAUSE_ROLE = 0x139c2898040ef16910dc9f44dc697df79363da767d8bc92f2e310312b816e46d;
    bytes32 constant ASSET_PROTECTION_ROLE = keccak256("ASSET_PROTECTION_ROLE");
    NooduPool pool;
    string json;
    address alice;
    address bob;
    address issuer;

    modifier onFork() {
        vm.skip(!vm.envOr("FORK", false));
        _;
    }

    function setUp() public {
        if (!vm.envOr("FORK", false)) return;
        assertEq(block.chainid, 4663);
        json = vm.readFile("test/fixtures/proofs.json");
        alice = vm.parseJsonAddress(json, ".alice");
        bob = vm.parseJsonAddress(json, ".bob");
        IHonkVerifier small = IHonkVerifier(address(new NooduTransferVerifier()));
        IHonkVerifier big = IHonkVerifier(address(new NooduPayoutVerifier()));
        vm.prank(vm.parseJsonAddress(json, ".deployer"));
        pool = new NooduPool(USDG, small, big);
        assertEq(address(pool), vm.parseJsonAddress(json, ".pool"));
        vm.prank(HOLDER);
        assertTrue(USDG.transfer(alice, 500e6));
        issuer = USDG.defaultAdmin();
        vm.startPrank(issuer);
        USDG.grantRole(PAUSE_ROLE, issuer);
        USDG.grantRole(ASSET_PROTECTION_ROLE, issuer);
        vm.stopPrank();
        vm.prank(alice);
        USDG.approve(address(pool), 500e6);
    }

    function _t(string memory name) internal view returns (NooduPool.Transfer memory) {
        return abi.decode(vm.parseJsonBytes(json, string.concat(".", name, ".data")), (NooduPool.Transfer));
    }

    function _b(string memory name) internal view returns (NooduPool.PayoutBatch memory) {
        return abi.decode(vm.parseJsonBytes(json, string.concat(".", name, ".data")), (NooduPool.PayoutBatch));
    }

    function _deposit() internal {
        NooduPool.Transfer memory t = _t("deposit");
        vm.prank(alice);
        pool.deposit(t, 500e6);
    }

    function test_fork_token_is_usdg() public onFork {
        assertEq(USDG.symbol(), "USDG");
        assertEq(USDG.decimals(), 6);
        assertEq(address(pool.token()), address(USDG));
    }

    function test_fork_whole_path() public onFork {
        uint256 bobBefore = USDG.balanceOf(bob);
        _deposit();
        assertEq(USDG.balanceOf(address(pool)), 500e6);
        assertEq(USDG.balanceOf(alice), 0);
        assertEq(USDG.allowance(alice, address(pool)), 0, "nothing stays approved");
        pool.payout(_b("payout")); // fifteen people
        pool.withdraw(_t("withdraw"), 5e6, bob);
        pool.send(_t("send"));
        assertEq(USDG.balanceOf(bob), bobBefore + 5e6);
        assertEq(USDG.balanceOf(address(pool)), 495e6);
        assertEq(pool.held(), 495e6);
        assertEq(pool.groupCount(), 4);
    }

    function test_fork_double_spend_is_refused() public onFork {
        _deposit();
        NooduPool.PayoutBatch memory b = _b("payout");
        pool.payout(b);
        vm.expectRevert(abi.encodeWithSelector(NooduPool.AlreadySpent.selector, b.nullifiers[0]));
        pool.payout(b);
        NooduPool.Transfer memory t = _t("payoutAgain"); // another valid proof for the same note
        vm.expectRevert(abi.encodeWithSelector(NooduPool.AlreadySpent.selector, t.nullifiers[0]));
        pool.withdraw(t, 500e6, bob);
        t = _t("withdraw");
        pool.withdraw(t, 5e6, bob);
        vm.expectRevert(abi.encodeWithSelector(NooduPool.AlreadySpent.selector, t.nullifiers[0]));
        pool.withdraw(t, 5e6, bob);
    }

    function test_fork_forged_proof_is_refused() public onFork {
        _deposit();
        pool.payout(_b("payout"));
        uint256 held = USDG.balanceOf(address(pool));
        NooduPool.Transfer memory t = _t("withdraw");
        t.proof[100] ^= 0x01;
        vm.expectRevert();
        pool.withdraw(t, 5e6, bob);
        t = _t("withdraw");
        vm.expectRevert();
        pool.withdraw(t, 5e6, alice); // another receiver
        vm.expectRevert();
        pool.withdraw(t, 6e6, bob); // another amount
        t.proof = new bytes(t.proof.length);
        vm.expectRevert();
        pool.withdraw(t, 5e6, bob);
        assertEq(USDG.balanceOf(address(pool)), held);
    }

    function test_fork_paused_usdg() public onFork {
        _deposit();
        pool.payout(_b("payout"));
        NooduPool.Transfer memory t = _t("withdraw");
        vm.prank(issuer);
        USDG.pause();
        vm.expectRevert(bytes4(keccak256("ContractPaused()")));
        pool.withdraw(t, 5e6, bob);
        assertFalse(pool.spent(t.nullifiers[0]));
        vm.prank(issuer);
        USDG.unpause();
        uint256 before = USDG.balanceOf(bob);
        pool.withdraw(t, 5e6, bob);
        assertEq(USDG.balanceOf(bob), before + 5e6);
    }

    function test_fork_frozen_pool() public onFork {
        _deposit();
        pool.payout(_b("payout"));
        NooduPool.Transfer memory t = _t("withdraw");
        vm.prank(issuer);
        USDG.freeze(address(pool));
        vm.expectRevert(bytes4(keccak256("AddressFrozen()")));
        pool.withdraw(t, 5e6, bob);
        assertFalse(pool.spent(t.nullifiers[0]));
        assertEq(USDG.balanceOf(address(pool)), 500e6);
        vm.prank(issuer);
        USDG.unfreeze(address(pool));
        uint256 before = USDG.balanceOf(bob);
        pool.withdraw(t, 5e6, bob);
        assertEq(USDG.balanceOf(bob), before + 5e6);
    }

    /// The worst case, shown as it is: after a wipe the notes are valid and nothing stands behind them.
    function test_fork_wiped_pool_cannot_pay() public onFork {
        _deposit();
        pool.payout(_b("payout"));
        vm.startPrank(issuer);
        USDG.freeze(address(pool));
        USDG.wipeFrozenAddress(address(pool));
        USDG.unfreeze(address(pool));
        vm.stopPrank();
        assertEq(USDG.balanceOf(address(pool)), 0);
        assertEq(pool.held(), 500e6);
        NooduPool.Transfer memory t = _t("withdraw");
        vm.expectRevert(bytes4(keccak256("InsufficientFunds()")));
        pool.withdraw(t, 5e6, bob);
        // Nobody can put new money into it by mistake.
        vm.prank(HOLDER);
        vm.expectRevert(bytes4(keccak256("PoolShort()")));
        pool.deposit(t, 5e6);
    }
}
