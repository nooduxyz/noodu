// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {MerkleTree} from "@openzeppelin/contracts/utils/structs/MerkleTree.sol";
import {PoseidonT3} from "poseidon-solidity/PoseidonT3.sol";

interface IHonkVerifier {
    function verify(bytes calldata proof, bytes32[] calldata publicInputs) external view returns (bool);
}

/// @title NooduPool: one token, held as private notes.
/// @notice First version, with small limits that nobody can raise. No owner, no fee, no pause, no upgrade in this contract.
/// @dev The token is USDG, which its issuer can pause and upgrade, and whose issuer can freeze an address or wipe its balance. If that
/// happens to this contract, nobody can withdraw for as long as it lasts. Nothing in this contract can prevent it.
///
/// A note is an amount that belongs to a key. The pool stores only a commitment to it. To spend a note its holder proves, without
/// saying which one, that the note is in the tree, that it is theirs, and that no money is created. The proof publishes a nullifier,
/// and each nullifier works once.
///
/// Public: every deposit and withdrawal (account and amount), the time of every transaction, the wallet that sends it, and whether it was
/// a deposit, a send, a payout or a withdrawal. Not published: who receives a private payment and how much.
contract NooduPool is ReentrancyGuardTransient {
    using MerkleTree for MerkleTree.Bytes32PushTree;
    using SafeERC20 for IERC20;

    enum Action {
        Deposit,
        Send,
        Payout,
        Withdraw,
        Exit
    }

    /// @param root       Any root this pool ever had.
    /// @param nullifiers One per spent note; padding when fewer than two notes are spent.
    /// @param notes      One sealed envelope per new note, all the same length.
    struct Transfer {
        bytes32 root;
        bytes32[2] nullifiers;
        bytes32[2] commitments;
        bytes notes;
        bytes proof;
    }

    struct PayoutBatch {
        bytes32 root;
        bytes32[2] nullifiers;
        bytes32[16] commitments;
        bytes notes;
        bytes proof;
    }

    /// Order of the BN254 scalar field. The verifier counts modulo P, so the same value plus P would be a second name for one nullifier.
    uint256 internal constant P = 21888242871839275222246405745257275088548364400416034343698204186575808495617;
    uint256 public constant ENVELOPE_BYTES = 120;
    /// Transactions the tree can hold. Each takes one group of 16 leaves.
    uint256 public constant MAX_GROUPS = 1 << GROUP_TREE_DEPTH;
    uint8 internal constant GROUP_TREE_DEPTH = 16;
    /// Both limits are permanent and apply to deposits only. A withdrawal has none. Twenty largest deposits close the pool for more.
    uint64 public constant MAX_DEPOSIT = 500e6;
    uint64 public constant MAX_HELD = 10_000e6;

    IERC20 public immutable token;
    IHonkVerifier public immutable transferVerifier;
    IHonkVerifier public immutable payoutVerifier;

    /// Hashes of 2, 4 and 8 empty leaves, used to fill a group that has only two notes.
    bytes32 internal immutable ZERO_1;
    bytes32 internal immutable ZERO_2;
    bytes32 internal immutable ZERO_3;

    MerkleTree.Bytes32PushTree private _tree;

    /// Money that belongs to notes. Tokens sent here without a deposit are not counted and cannot be moved.
    uint256 public held;
    uint256 public groupCount;
    bytes32 public root;
    mapping(bytes32 root => bool) public isRoot;
    mapping(bytes32 nullifier => bool) public spent;

    /// @param group   Place in the tree: note i of this transaction is leaf 16 * group + i. MAX_GROUPS for an exit, which adds no notes.
    /// @param account Depositor or receiver of a withdrawal. Zero for a send or a payout.
    event Transaction(
        uint256 indexed group, Action indexed action, address indexed account, uint64 amount, bytes32[2] nullifiers, bytes32[] commitments, bytes notes
    );

    error UnknownRoot();
    error NotAField();
    error AlreadySpent(bytes32 nullifier);
    error BadEnvelopes();
    error BadAmount();
    error BadReceiver();
    error DepositTooLarge();
    error PoolLimitReached();
    error PoolShort();
    error TreeFull();
    error TreeNotFull();
    error BadProof();
    error WrongTokenAmount();

    constructor(IERC20 token_, IHonkVerifier transferVerifier_, IHonkVerifier payoutVerifier_) {
        token = token_;
        transferVerifier = transferVerifier_;
        payoutVerifier = payoutVerifier_;
        ZERO_1 = _hash(0, 0);
        ZERO_2 = _hash(ZERO_1, ZERO_1);
        ZERO_3 = _hash(ZERO_2, ZERO_2);
        root = _tree.setup(GROUP_TREE_DEPTH, _hash(ZERO_3, ZERO_3), _hash);
        isRoot[root] = true;
    }

    // --------------------------------------------------------------------------------------------- actions

    /// @notice Turns `amount` of the caller's tokens into private notes. The proof names the caller, so nobody else can use it.
    function deposit(Transfer calldata t, uint64 amount) external nonReentrant {
        if (amount == 0) revert BadAmount();
        if (amount > MAX_DEPOSIT) revert DepositTooLarge();
        if (held + amount > MAX_HELD) revert PoolLimitReached();
        // If the issuer took money out of this contract, a new deposit would only pay the older notes.
        if (token.balanceOf(address(this)) < held) revert PoolShort();
        _check(t, Action.Deposit, msg.sender, amount);
        held += amount;
        _record(t, Action.Deposit, msg.sender, amount);
        uint256 before = token.balanceOf(address(this));
        token.safeTransferFrom(msg.sender, address(this), amount);
        if (token.balanceOf(address(this)) != before + amount) revert WrongTokenAmount();
    }

    /// @notice Moves money from notes to notes. Anybody may submit it: a copy does exactly what the original would have done.
    function send(Transfer calldata t) external nonReentrant {
        _check(t, Action.Send, address(0), 0);
        _record(t, Action.Send, address(0), 0);
    }

    /// @notice Pays up to fifteen people at once. How many of the sixteen notes are padding is not visible.
    function payout(PayoutBatch calldata b) external nonReentrant {
        if (b.notes.length != 16 * ENVELOPE_BYTES) revert BadEnvelopes();
        _spend(b.root, b.nullifiers);
        bytes32[] memory inputs = new bytes32[](22);
        for (uint256 i; i < 16; ++i) inputs[6 + i] = _field(b.commitments[i]);
        _prove(payoutVerifier, b.proof, inputs, b.root, b.nullifiers, Action.Payout, address(0), 0, b.notes);

        bytes32[16] memory level = b.commitments;
        for (uint256 n = 8; n > 0; n >>= 1) {
            for (uint256 i; i < n; ++i) level[i] = _hash(level[2 * i], level[2 * i + 1]);
        }
        uint256 group = _push(level[0]);
        bytes32[] memory list = new bytes32[](16);
        for (uint256 i; i < 16; ++i) list[i] = b.commitments[i];
        emit Transaction(group, Action.Payout, address(0), 0, b.nullifiers, list, b.notes);
    }

    /// @notice Pays `amount` out of notes to `to`. The receiver is part of the proof: a copied transaction still pays the same account.
    function withdraw(Transfer calldata t, uint64 amount, address to) external nonReentrant {
        _checkOut(t, Action.Withdraw, to, amount);
        _record(t, Action.Withdraw, to, amount);
        token.safeTransfer(to, amount);
    }

    /// @notice Only when the tree is full. Pays out whole notes and adds nothing to the tree, so a full tree never locks money in.
    /// Any change in the proof is lost, which is why this is a separate action the holder has to choose.
    function exit(Transfer calldata t, uint64 amount, address to) external nonReentrant {
        if (groupCount < MAX_GROUPS) revert TreeNotFull();
        _checkOut(t, Action.Exit, to, amount);
        emit Transaction(MAX_GROUPS, Action.Exit, to, amount, t.nullifiers, new bytes32[](0), "");
        token.safeTransfer(to, amount);
    }

    // --------------------------------------------------------------------------------------------- views

    /// @notice What a proof is tied to: this chain, this pool, one action, one account, one amount, and these envelopes.
    function contextOf(Action action, address account, uint64 amount, bytes calldata notes) public view returns (bytes32) {
        return bytes32(uint256(keccak256(abi.encode(block.chainid, address(this), action, account, amount, keccak256(notes)))) % P);
    }

    // --------------------------------------------------------------------------------------------- internals

    function _checkOut(Transfer calldata t, Action action, address to, uint64 amount) private {
        if (amount == 0) revert BadAmount();
        if (to == address(0) || to == address(this)) revert BadReceiver();
        _check(t, action, to, amount);
        held -= amount;
    }

    function _check(Transfer calldata t, Action action, address account, uint64 amount) private {
        if (t.notes.length != 2 * ENVELOPE_BYTES) revert BadEnvelopes();
        _spend(t.root, t.nullifiers);
        bytes32[] memory inputs = new bytes32[](8);
        inputs[6] = _field(t.commitments[0]);
        inputs[7] = _field(t.commitments[1]);
        _prove(transferVerifier, t.proof, inputs, t.root, t.nullifiers, action, account, amount, t.notes);
    }

    function _spend(bytes32 root_, bytes32[2] calldata nullifiers) private {
        if (!isRoot[root_]) revert UnknownRoot();
        for (uint256 i; i < 2; ++i) {
            bytes32 n = _field(nullifiers[i]);
            if (spent[n]) revert AlreadySpent(n);
            spent[n] = true;
        }
    }

    /// Fills the shared inputs in the order of `main` in circuits/: root, public_in, public_out, context, nullifiers, then commitments.
    function _prove(
        IHonkVerifier verifier,
        bytes calldata proof,
        bytes32[] memory inputs,
        bytes32 root_,
        bytes32[2] calldata nullifiers,
        Action action,
        address account,
        uint64 amount,
        bytes calldata notes
    ) private view {
        inputs[0] = root_;
        if (action == Action.Deposit) inputs[1] = bytes32(uint256(amount));
        else inputs[2] = bytes32(uint256(amount));
        inputs[3] = contextOf(action, account, amount, notes);
        inputs[4] = nullifiers[0];
        inputs[5] = nullifiers[1];
        if (!verifier.verify(proof, inputs)) revert BadProof();
    }

    function _record(Transfer calldata t, Action action, address account, uint64 amount) private {
        bytes32 node = _hash(t.commitments[0], t.commitments[1]);
        uint256 group = _push(_hash(_hash(_hash(node, ZERO_1), ZERO_2), ZERO_3));
        bytes32[] memory list = new bytes32[](2);
        list[0] = t.commitments[0];
        list[1] = t.commitments[1];
        emit Transaction(group, action, account, amount, t.nullifiers, list, t.notes);
    }

    function _push(bytes32 groupRoot) private returns (uint256 group) {
        if (groupCount == MAX_GROUPS) revert TreeFull();
        bytes32 newRoot;
        (group, newRoot) = _tree.push(groupRoot, _hash);
        groupCount = group + 1;
        root = newRoot;
        isRoot[newRoot] = true;
    }

    function _field(bytes32 v) private pure returns (bytes32) {
        if (uint256(v) >= P) revert NotAField();
        return v;
    }

    function _hash(bytes32 a, bytes32 b) private pure returns (bytes32) {
        return bytes32(PoseidonT3.hash([uint256(a), uint256(b)]));
    }
}
