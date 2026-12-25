// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {NooduPool, IHonkVerifier} from "../src/NooduPool.sol";
import {MockUSDG} from "./MockUSDG.sol";

/// Says yes to everything, so these tests show what the pool enforces even when proofs mean nothing.
contract YesVerifier is IHonkVerifier {
    function verify(bytes calldata, bytes32[] calldata inputs) external pure returns (bool) {
        return inputs.length == 8 || inputs.length == 22;
    }
}

contract NoVerifier is IHonkVerifier {
    function verify(bytes calldata, bytes32[] calldata) external pure returns (bool) {
        return false;
    }
}

/// A token that calls back into the pool in the middle of a transfer.
contract CallbackToken is ERC20("Callback", "CB") {
    NooduPool public pool;
    bytes public attack;
    bool public blocked;

    function arm(NooduPool p, bytes calldata data) external {
        pool = p;
        attack = data;
    }

    function mint(address to, uint256 a) external {
        _mint(to, a);
    }

    function _update(address from, address to, uint256 a) internal override {
        super._update(from, to, a);
        if (attack.length != 0) {
            bytes memory data = attack;
            delete attack;
            (bool ok, bytes memory why) = address(pool).call(data);
            blocked = !ok && bytes4(why) == bytes4(keccak256("ReentrancyGuardReentrantCall()"));
        }
    }
}

/// Keeps one percent of every transfer.
contract FeeToken is ERC20("Fee", "FEE") {
    function mint(address to, uint256 a) external {
        _mint(to, a);
    }

    function _update(address from, address to, uint256 a) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 fee = a / 100;
            super._update(from, address(1), fee);
            a -= fee;
        }
        super._update(from, to, a);
    }
}

contract Handler is Test {
    NooduPool public pool;
    CallbackToken public token;
    uint256 public deposited;
    uint256 public withdrawn;
    uint256 public transactions;
    uint256 private salt;

    constructor(NooduPool p, CallbackToken t) {
        pool = p;
        token = t;
        t.approve(address(p), type(uint256).max);
    }

    function _next() private returns (bytes32) {
        return bytes32(uint256(keccak256(abi.encode(++salt))) >> 8);
    }

    function _t() private returns (NooduPool.Transfer memory t) {
        t.root = pool.root();
        t.nullifiers = [_next(), _next()];
        t.commitments = [_next(), _next()];
        t.notes = new bytes(240);
    }

    function deposit(uint64 amount) external {
        amount = uint64(bound(amount, 1, 500e6));
        if (pool.held() + amount > pool.MAX_HELD()) return;
        token.mint(address(this), amount);
        pool.deposit(_t(), amount);
        deposited += amount;
        ++transactions;
    }

    function withdraw(uint64 amount) external {
        if (pool.held() == 0) return;
        amount = uint64(bound(amount, 1, pool.held()));
        pool.withdraw(_t(), amount, address(0xb0b));
        withdrawn += amount;
        ++transactions;
    }

    function withdrawTooMuch(uint64 extra) external {
        uint256 amount = pool.held() + bound(extra, 1, 1e12);
        NooduPool.Transfer memory t = _t();
        (bool ok,) = address(pool).call(abi.encodeCall(pool.withdraw, (t, uint64(amount), address(0xb0b))));
        assertFalse(ok, "more than the pool holds");
    }

    function send() external {
        pool.send(_t());
        ++transactions;
    }

    function donate(uint64 amount) external {
        token.mint(address(pool), amount);
    }
}

contract NooduInvariantTest is Test {
    NooduPool pool;
    CallbackToken token;
    Handler handler;

    function setUp() public {
        token = new CallbackToken();
        YesVerifier yes = new YesVerifier();
        pool = new NooduPool(token, yes, yes);
        handler = new Handler(pool, token);
        targetContract(address(handler));
    }

    function invariant_money_adds_up() public view {
        assertEq(pool.held(), handler.deposited() - handler.withdrawn());
        assertGe(token.balanceOf(address(pool)), pool.held());
        assertLe(pool.held(), pool.MAX_HELD());
        assertEq(token.balanceOf(address(0xb0b)), handler.withdrawn());
    }

    function invariant_one_group_per_transaction() public view {
        assertEq(pool.groupCount(), handler.transactions());
        assertTrue(pool.isRoot(pool.root()));
    }

    function _t(NooduPool p, uint256 n) internal view returns (NooduPool.Transfer memory t) {
        t.root = p.root();
        t.nullifiers = [bytes32(n), bytes32(n + 1)];
        t.commitments = [bytes32(n + 2), bytes32(n + 3)];
        t.notes = new bytes(240);
    }

    /// Twenty largest deposits fill the pool exactly. Not one unit more fits, and a withdrawal makes exactly its own room again.
    function test_pool_limit() public {
        assertEq(pool.MAX_HELD(), 10_000e6);
        assertEq(pool.MAX_DEPOSIT(), 500e6);
        token.mint(address(this), 20_000e6);
        token.approve(address(pool), type(uint256).max);
        for (uint256 i; i < 19; ++i) pool.deposit(_t(pool, 10 * i + 10), 500e6);
        pool.deposit(_t(pool, 1000), 500e6 - 1);
        NooduPool.Transfer memory t = _t(pool, 5000);
        vm.expectRevert(NooduPool.PoolLimitReached.selector);
        pool.deposit(t, 2);
        pool.deposit(t, 1);
        assertEq(pool.held(), 10_000e6);
        t = _t(pool, 6000);
        vm.expectRevert(NooduPool.PoolLimitReached.selector);
        pool.deposit(t, 1);
        pool.withdraw(t, 3e6, address(0xb0b)); // the limit never blocks a withdrawal
        t = _t(pool, 7000);
        vm.expectRevert(NooduPool.PoolLimitReached.selector);
        pool.deposit(t, 3e6 + 1);
        pool.deposit(t, 3e6);
        assertEq(pool.held(), 10_000e6);
        pool.withdraw(_t(pool, 8000), 10_000e6, address(0xb0b)); // the whole pool in one withdrawal
        assertEq(pool.held(), 0);
    }

    /// After a wipe the pool owes more than it has. A new deposit would only pay the older notes, so it is refused.
    function test_newcomer_never_pays_for_a_wipe() public {
        MockUSDG usd = new MockUSDG();
        YesVerifier yes = new YesVerifier();
        NooduPool p = new NooduPool(usd, yes, yes);
        address old = makeAddr("old");
        address fresh = makeAddr("fresh");
        usd.mint(old, 500e6);
        usd.mint(fresh, 500e6);
        vm.prank(old);
        usd.approve(address(p), 500e6);
        vm.prank(fresh);
        usd.approve(address(p), 500e6);
        NooduPool.Transfer memory t = _t(p, 10);
        vm.prank(old);
        p.deposit(t, 500e6);
        usd.wipe(address(p));
        usd.setFrozen(address(p), false);
        t = _t(p, 20);
        vm.prank(fresh);
        vm.expectRevert(bytes4(keccak256("PoolShort()")));
        p.deposit(t, 500e6);
        assertEq(usd.balanceOf(fresh), 500e6);
        // One unit short is short. Exactly covered is enough again.
        usd.mint(address(p), 500e6 - 1);
        vm.prank(fresh);
        vm.expectRevert(bytes4(keccak256("PoolShort()")));
        p.deposit(t, 1);
        usd.mint(address(p), 1);
        vm.prank(fresh);
        p.deposit(t, 500e6);
        p.withdraw(_t(p, 30), 500e6, old);
        p.withdraw(_t(p, 40), 500e6, fresh);
    }

    /// After its last transaction a pool refuses every new note and still pays whole notes out.
    function test_full_tree_refuses_new_notes_and_pays_exits() public {
        MockUSDG usd = new MockUSDG();
        YesVerifier yes = new YesVerifier();
        NooduPool p = new NooduPool(usd, yes, yes);
        address who = makeAddr("who");
        usd.mint(who, 200e6);
        vm.startPrank(who);
        usd.approve(address(p), 200e6);
        p.deposit(_t(p, 10), 100e6);
        vm.record();
        p.groupCount();
        (bytes32[] memory reads,) = vm.accesses(address(p));
        uint256 last = p.MAX_GROUPS();
        vm.store(address(p), reads[0], bytes32(last));
        NooduPool.Transfer memory t = _t(p, 20);
        vm.expectRevert(NooduPool.TreeFull.selector);
        p.deposit(t, 100e6);
        vm.expectRevert(NooduPool.TreeFull.selector);
        p.send(t);
        vm.expectRevert(NooduPool.TreeFull.selector);
        p.withdraw(t, 1e6, who);
        p.exit(t, 100e6, who);
        vm.stopPrank();
        assertEq(usd.balanceOf(who), 200e6);
        assertEq(p.held(), 0);
    }

    /// Tokens sent here without a deposit take no room, so nobody can close the pool that way.
    function test_a_gift_takes_no_room() public {
        token.mint(address(pool), 50_000e6);
        token.mint(address(this), 500e6);
        token.approve(address(pool), 500e6);
        pool.deposit(_t(pool, 10), 500e6);
        assertEq(pool.held(), 500e6);
    }

    function test_same_nullifier_in_both_places() public {
        NooduPool.Transfer memory t = _t(pool, 1);
        t.nullifiers[1] = t.nullifiers[0];
        vm.expectRevert(abi.encodeWithSelector(NooduPool.AlreadySpent.selector, t.nullifiers[0]));
        pool.send(t);
    }

    function test_reentry_is_blocked() public {
        token.mint(address(this), 100);
        token.approve(address(pool), 100);
        pool.deposit(_t(pool, 1), 100);
        NooduPool.Transfer memory again = _t(pool, 50);
        token.arm(pool, abi.encodeCall(pool.withdraw, (again, 50, address(0xb0b))));
        pool.withdraw(_t(pool, 10), 50, address(0xb0b));
        assertTrue(token.blocked());
        assertEq(token.balanceOf(address(0xb0b)), 50);
    }

    function test_token_with_a_fee_is_refused() public {
        FeeToken fee = new FeeToken();
        YesVerifier yes = new YesVerifier();
        NooduPool p = new NooduPool(fee, yes, yes);
        fee.mint(address(this), 1000);
        fee.approve(address(p), 1000);
        NooduPool.Transfer memory t = _t(p, 1);
        vm.expectRevert(NooduPool.WrongTokenAmount.selector);
        p.deposit(t, 1000);
    }

    function test_a_verifier_that_says_no() public {
        NoVerifier no = new NoVerifier();
        NooduPool p = new NooduPool(token, no, no);
        NooduPool.Transfer memory t = _t(p, 1);
        vm.expectRevert(NooduPool.BadProof.selector);
        p.send(t);
    }
}
