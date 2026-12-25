// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {NooduPool, IHonkVerifier} from "../src/NooduPool.sol";
import {MockUSDG} from "./MockUSDG.sol";
import {NooduTransferVerifier} from "../src/verifiers/NooduTransferVerifier.sol";
import {NooduPayoutVerifier} from "../src/verifiers/NooduPayoutVerifier.sol";

/// Real proofs made by the site's own prover (scripts/make-fixtures.mts), against the real verifiers.
contract NooduPoolTest is Test {
    uint256 constant P = 21888242871839275222246405745257275088548364400416034343698204186575808495617;
    NooduPool pool;
    MockUSDG usd;
    string json;
    address alice;
    address bob;

    function setUp() public {
        vm.chainId(4663);
        json = vm.readFile("test/fixtures/proofs.json");
        alice = vm.parseJsonAddress(json, ".alice");
        bob = vm.parseJsonAddress(json, ".bob");
        usd = new MockUSDG();
        IHonkVerifier small = IHonkVerifier(address(new NooduTransferVerifier()));
        IHonkVerifier big = IHonkVerifier(address(new NooduPayoutVerifier()));
        vm.prank(vm.parseJsonAddress(json, ".deployer"));
        pool = new NooduPool(usd, small, big);
        assertEq(address(pool), vm.parseJsonAddress(json, ".pool"));
        vm.warp(10 days);
        vm.startPrank(alice);
        usd.approve(address(pool), type(uint256).max);
        vm.stopPrank();
        usd.mint(alice, 5_000e6);
    }

    function _t(string memory name) internal view returns (NooduPool.Transfer memory) {
        return abi.decode(vm.parseJsonBytes(json, string.concat(".", name, ".data")), (NooduPool.Transfer));
    }

    function _b(string memory name) internal view returns (NooduPool.PayoutBatch memory) {
        return abi.decode(vm.parseJsonBytes(json, string.concat(".", name, ".data")), (NooduPool.PayoutBatch));
    }

    function _rootAfter(string memory name) internal view returns (bytes32) {
        return vm.parseJsonBytes32(json, string.concat(".", name, ".rootAfter"));
    }

    function _deposit() internal {
        NooduPool.Transfer memory t = _t("deposit");
        vm.prank(alice);
        pool.deposit(t, 500e6);
    }

    function _depositAndPay() internal {
        _deposit();
        pool.payout(_b("payout"));
    }

    // ------------------------------------------------------------------------------------------- the whole path

    function test_deposit_payout_withdraw_send() public {
        _deposit();
        assertEq(pool.root(), _rootAfter("deposit"), "browser and contract agree on the tree");
        assertEq(usd.balanceOf(address(pool)), 500e6);
        assertEq(pool.held(), 500e6);
        pool.payout(_b("payout"));
        assertEq(pool.root(), _rootAfter("payout"));
        assertEq(pool.held(), 500e6, "a payout moves nothing in public");
        pool.withdraw(_t("withdraw"), 5e6, bob);
        assertEq(usd.balanceOf(bob), 5e6);
        assertEq(pool.held(), 495e6);
        pool.send(_t("send"));
        assertEq(pool.root(), _rootAfter("send"));
        assertEq(pool.groupCount(), 4);
    }

    function test_context_matches_the_site() public view {
        assertEq(pool.contextOf(NooduPool.Action.Withdraw, bob, 5e6, _t("withdraw").notes), vm.parseJsonBytes32(json, ".withdraw.context"));
        assertEq(pool.contextOf(NooduPool.Action.Payout, address(0), 0, _b("payout").notes), vm.parseJsonBytes32(json, ".payout.context"));
    }

    // ------------------------------------------------------------------------------------------- spending twice

    function test_same_transaction_twice() public {
        _depositAndPay();
        NooduPool.PayoutBatch memory b = _b("payout");
        vm.expectRevert(abi.encodeWithSelector(NooduPool.AlreadySpent.selector, b.nullifiers[0]));
        pool.payout(b);
    }

    function test_two_valid_proofs_for_one_note() public {
        _depositAndPay();
        NooduPool.Transfer memory t = _t("payoutAgain");
        vm.expectRevert(abi.encodeWithSelector(NooduPool.AlreadySpent.selector, t.nullifiers[0]));
        pool.withdraw(t, 500e6, bob);
        assertEq(usd.balanceOf(bob), 0);
    }

    function test_the_other_order_also_pays_once() public {
        _deposit();
        pool.withdraw(_t("payoutAgain"), 500e6, bob);
        assertEq(usd.balanceOf(bob), 500e6);
        NooduPool.PayoutBatch memory b = _b("payout");
        vm.expectRevert(abi.encodeWithSelector(NooduPool.AlreadySpent.selector, b.nullifiers[0]));
        pool.payout(b);
    }

    /// The verifier counts modulo P. Without the range check, n + P would spend the same note again.
    function test_second_name_of_a_nullifier() public {
        _depositAndPay();
        for (uint256 i; i < 2; ++i) {
            NooduPool.PayoutBatch memory c = _b("payout");
            c.nullifiers[0] = bytes32(uint256(c.nullifiers[0]) + P);
            if (i == 1) c.nullifiers[1] = bytes32(uint256(c.nullifiers[1]) + P);
            vm.expectRevert(NooduPool.NotAField.selector);
            pool.payout(c);
        }
        NooduPool.Transfer memory t = _t("withdraw");
        t.commitments[1] = bytes32(uint256(t.commitments[1]) + P);
        vm.expectRevert(NooduPool.NotAField.selector);
        pool.withdraw(t, 5e6, bob);
    }

    // ------------------------------------------------------------------------------------------- forged proofs

    function test_forged_proofs() public {
        _depositAndPay();
        NooduPool.Transfer memory t = _t("withdraw");
        uint256 length = t.proof.length;
        bytes[4] memory forged = [bytes(""), new bytes(length), abi.encodePacked(t.proof, bytes32(0)), _t("send").proof];
        for (uint256 i; i < 4; ++i) {
            t.proof = forged[i];
            vm.expectRevert();
            pool.withdraw(t, 5e6, bob);
        }
        assertEq(usd.balanceOf(bob), 0);
    }

    function testFuzz_changed_proof(uint256 at, uint8 bit) public {
        _depositAndPay();
        NooduPool.Transfer memory t = _t("withdraw");
        at = bound(at, 0, t.proof.length - 1);
        t.proof[at] = bytes1(uint8(t.proof[at]) ^ uint8(1 << (bit % 8)));
        vm.expectRevert();
        pool.withdraw(t, 5e6, bob);
    }

    function test_changed_public_values() public {
        _depositAndPay();
        bytes32 other = bytes32(uint256(7));
        NooduPool.Transfer memory t = _t("withdraw");
        t.nullifiers[1] = other;
        vm.expectRevert();
        pool.withdraw(t, 5e6, bob);
        t = _t("withdraw");
        t.commitments[0] = other;
        vm.expectRevert();
        pool.withdraw(t, 5e6, bob);
        t = _t("withdraw");
        t.notes[5] = bytes1(uint8(t.notes[5]) ^ 1);
        vm.expectRevert();
        pool.withdraw(t, 5e6, bob);
        t = _t("withdraw");
        t.root = _rootAfter("deposit"); // a real root, but not the one of the proof
        vm.expectRevert();
        pool.withdraw(t, 5e6, bob);
        // Untouched, it still works: each refusal above came from the change alone.
        pool.withdraw(_t("withdraw"), 5e6, bob);
    }

    function test_wrong_roots() public {
        NooduPool.PayoutBatch memory b = _b("payout");
        vm.expectRevert(NooduPool.UnknownRoot.selector); // the deposit is not there yet
        pool.payout(b);
        _deposit();
        b.root = keccak256("x");
        vm.expectRevert(NooduPool.UnknownRoot.selector);
        pool.payout(b);
        b.root = bytes32(0);
        vm.expectRevert(NooduPool.UnknownRoot.selector);
        pool.payout(b);
    }

    function test_an_older_root_still_works() public {
        _depositAndPay();
        pool.withdraw(_t("withdraw"), 5e6, bob);
        pool.send(_t("send"));
        NooduPool.Transfer memory t = _t("withdraw");
        assertTrue(pool.isRoot(t.root));
        assertTrue(t.root != pool.root());
    }

    // ------------------------------------------------------------------------------------------- front-running and limits

    function test_withdrawal_cannot_be_redirected() public {
        _depositAndPay();
        address thief = makeAddr("thief");
        NooduPool.Transfer memory t = _t("withdraw");
        vm.startPrank(thief);
        vm.expectRevert();
        pool.withdraw(t, 5e6, thief);
        vm.expectRevert();
        pool.withdraw(t, 6e6, bob);
        vm.expectRevert();
        pool.withdraw(t, 4e6, bob);
        // An exact copy goes through, and pays the account the holder chose.
        pool.withdraw(t, 5e6, bob);
        vm.stopPrank();
        assertEq(usd.balanceOf(bob), 5e6);
        assertEq(usd.balanceOf(thief), 0);
    }

    function test_deposit_belongs_to_its_sender() public {
        address other = makeAddr("other");
        usd.mint(other, 500e6);
        vm.startPrank(other);
        usd.approve(address(pool), type(uint256).max);
        NooduPool.Transfer memory t = _t("deposit");
        vm.expectRevert();
        pool.deposit(t, 500e6);
        vm.stopPrank();
        _deposit();
    }

    function test_one_action_is_not_another() public {
        _depositAndPay();
        NooduPool.Transfer memory t = _t("send");
        vm.expectRevert();
        pool.withdraw(t, 1e6, bob);
        t = _t("withdraw");
        vm.expectRevert();
        pool.send(t);
        vm.prank(alice);
        vm.expectRevert();
        pool.deposit(t, 5e6);
    }

    function test_other_chain_or_pool() public {
        _depositAndPay();
        NooduPool.Transfer memory t = _t("withdraw");
        vm.chainId(46630);
        vm.expectRevert();
        pool.withdraw(t, 5e6, bob);
        vm.chainId(4663);
        NooduPool twin = new NooduPool(usd, pool.transferVerifier(), pool.payoutVerifier());
        NooduPool.Transfer memory d = _t("deposit");
        assertTrue(twin.isRoot(d.root));
        vm.startPrank(alice);
        usd.approve(address(twin), type(uint256).max);
        vm.expectRevert();
        twin.deposit(d, 500e6);
        vm.stopPrank();
    }

    function test_bad_arguments() public {
        _depositAndPay();
        NooduPool.Transfer memory t = _t("withdraw");
        vm.expectRevert(NooduPool.BadAmount.selector);
        pool.withdraw(t, 0, bob);
        vm.expectRevert(NooduPool.BadReceiver.selector);
        pool.withdraw(t, 5e6, address(0));
        vm.expectRevert(NooduPool.BadReceiver.selector);
        pool.withdraw(t, 5e6, address(pool));
        vm.startPrank(alice);
        vm.expectRevert(NooduPool.BadAmount.selector);
        pool.deposit(t, 0);
        vm.expectRevert(NooduPool.DepositTooLarge.selector);
        pool.deposit(t, 500e6 + 1);
        vm.stopPrank();
        t.notes = abi.encodePacked(t.notes, bytes1(0));
        vm.expectRevert(NooduPool.BadEnvelopes.selector);
        pool.withdraw(t, 5e6, bob);
        NooduPool.PayoutBatch memory b = _b("payout");
        b.notes = new bytes(15 * 120);
        vm.expectRevert(NooduPool.BadEnvelopes.selector);
        pool.payout(b);
    }

    function test_deposit_without_tokens_changes_nothing() public {
        vm.prank(alice);
        usd.approve(address(pool), 0);
        NooduPool.Transfer memory t = _t("deposit");
        bytes32 before = pool.root();
        vm.prank(alice);
        vm.expectRevert();
        pool.deposit(t, 500e6);
        assertEq(pool.root(), before);
        assertEq(pool.held(), 0);
        assertFalse(pool.spent(t.nullifiers[0]));
    }

    // ------------------------------------------------------------------------------------------- a full tree

    function test_full_tree_still_pays_out() public {
        _depositAndPay();
        pool.withdraw(_t("withdraw"), 5e6, bob);
        pool.send(_t("send"));
        NooduPool.Transfer memory t = _t("exit");
        vm.expectRevert(NooduPool.TreeNotFull.selector);
        pool.exit(t, 1e6, bob);
        vm.record();
        pool.groupCount();
        (bytes32[] memory reads,) = vm.accesses(address(pool));
        vm.store(address(pool), reads[0], bytes32(uint256(1 << 16)));
        assertEq(pool.groupCount(), pool.MAX_GROUPS());
        vm.expectRevert(); // an exit proof is not a withdrawal proof
        pool.withdraw(t, 1e6, bob);
        pool.exit(t, 1e6, bob);
        assertEq(usd.balanceOf(bob), 6e6);
        vm.expectRevert(abi.encodeWithSelector(NooduPool.AlreadySpent.selector, t.nullifiers[0]));
        pool.exit(t, 1e6, bob);
    }

    // ------------------------------------------------------------------------------------------- limits and the issuer

    /// The proof is for 500, exactly the largest deposit. One unit more is refused before the proof is looked at.
    function test_largest_deposit_is_exact() public {
        assertEq(pool.MAX_DEPOSIT(), 500e6);
        assertEq(pool.MAX_HELD(), 10_000e6);
        NooduPool.Transfer memory t = _t("deposit");
        vm.startPrank(alice);
        vm.expectRevert(NooduPool.DepositTooLarge.selector);
        pool.deposit(t, 500e6 + 1);
        pool.deposit(t, 500e6);
        vm.stopPrank();
        assertEq(pool.held(), 500e6);
    }

    function test_paused_token_delays_and_loses_nothing() public {
        _depositAndPay();
        usd.setPaused(true);
        NooduPool.Transfer memory t = _t("withdraw");
        vm.expectRevert(MockUSDG.ContractPaused.selector);
        pool.withdraw(t, 5e6, bob);
        assertFalse(pool.spent(t.nullifiers[0]), "the note is still there");
        assertEq(pool.held(), 500e6);
        usd.setPaused(false);
        pool.withdraw(t, 5e6, bob);
        assertEq(usd.balanceOf(bob), 5e6);
    }

    function test_frozen_pool_delays_and_loses_nothing() public {
        _depositAndPay();
        usd.setFrozen(address(pool), true);
        NooduPool.Transfer memory t = _t("withdraw");
        vm.expectRevert(MockUSDG.Frozen.selector);
        pool.withdraw(t, 5e6, bob);
        assertFalse(pool.spent(t.nullifiers[0]), "the note is still there");
        usd.setFrozen(address(pool), false);
        pool.withdraw(t, 5e6, bob);
        assertEq(usd.balanceOf(bob), 5e6);
    }

    /// A wiped balance is gone. The notes stay valid and nothing stands behind them.
    function test_wiped_pool_cannot_pay() public {
        _depositAndPay();
        usd.wipe(address(pool));
        usd.setFrozen(address(pool), false);
        assertEq(pool.held(), 500e6);
        NooduPool.Transfer memory t = _t("withdraw");
        vm.expectRevert();
        pool.withdraw(t, 5e6, bob);
        usd.mint(address(pool), 5e6);
        pool.withdraw(t, 5e6, bob);
        assertEq(usd.balanceOf(bob), 5e6);
    }

    function test_frozen_receiver_can_choose_another_account() public {
        _depositAndPay();
        usd.setFrozen(bob, true);
        NooduPool.Transfer memory t = _t("withdraw");
        vm.expectRevert(MockUSDG.Frozen.selector);
        pool.withdraw(t, 5e6, bob);
        assertFalse(pool.spent(t.nullifiers[0]), "a new proof for another account still works");
    }
}
