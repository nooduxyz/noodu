use crate::{check_transaction, commitment_of, Input, nullifier_of, Output, owner_of, root_of, TREE_DEPTH};

global SIBLINGS: [Field; TREE_DEPTH] = [7; TREE_DEPTH];

fn note(amount: u64, key: Field, index: Field) -> Input {
    Input { amount, spend_key: key, blinding: 99, index, siblings: SIBLINGS }
}

fn root_for(n: Input) -> Field {
    root_of(commitment_of(n.amount, owner_of(n.spend_key), n.blinding), n.index.to_le_bits(), n.siblings)
}

fn nullifier_for(n: Input) -> Field {
    nullifier_of(commitment_of(n.amount, owner_of(n.spend_key), n.blinding), n.index, n.spend_key)
}

fn run(root: Field, public_in: u64, public_out: u64, a: Input, b: Input, x: u64, y: u64) {
    let outputs = [Output { amount: x, owner: 5, blinding: 1 }, Output { amount: y, owner: 6, blinding: 2 }];
    let commitments = [commitment_of(x, 5, 1), commitment_of(y, 6, 2)];
    check_transaction(root, public_in, public_out, [nullifier_for(a), nullifier_for(b)], commitments, [a, b], outputs);
}

#[test]
fn deposit_from_nothing() {
    run(123, 100, 0, note(0, 1, 0), note(0, 2, 0), 60, 40);
}

#[test]
fn spend_one_note() {
    let a = note(100, 11, 5);
    run(root_for(a), 0, 30, a, note(0, 2, 0), 60, 10);
}

#[test(should_fail_with = "note is not in the tree")]
fn wrong_root() {
    let a = note(100, 11, 5);
    run(root_for(a) + 1, 0, 0, a, note(0, 2, 0), 60, 40);
}

#[test(should_fail_with = "amounts do not match")]
fn money_from_nothing() {
    let a = note(100, 11, 5);
    run(root_for(a), 0, 0, a, note(0, 2, 0), 60, 41);
}

#[test(should_fail_with = "amounts do not match")]
fn sum_that_would_wrap_a_u64() {
    // 2^64 - 1 plus 101 is 100 when counted in 64 bits.
    let a = note(100, 11, 5);
    run(root_for(a), 0, 0, a, note(0, 2, 0), 18446744073709551615, 101);
}

#[test(should_fail_with = "same note twice")]
fn same_note_in_both_inputs() {
    let a = note(100, 11, 5);
    run(root_for(a), 0, 0, a, a, 100, 100);
}

#[test(should_fail_with = "wrong nullifier")]
fn another_nullifier() {
    let a = note(100, 11, 5);
    let b = note(0, 2, 0);
    let outputs = [Output { amount: 100, owner: 5, blinding: 1 }, Output { amount: 0, owner: 6, blinding: 2 }];
    let commitments = [commitment_of(100, 5, 1), commitment_of(0, 6, 2)];
    check_transaction(root_for(a), 0, 0, [nullifier_for(a) + 1, nullifier_for(b)], commitments, [a, b], outputs);
}

#[test(should_fail)]
fn index_longer_than_the_tree() {
    // The same leaf under a second index would have a second nullifier.
    let a = note(100, 11, 5);
    let b = note(100, 11, 5 + 1048576);
    run(root_for(a), 0, 0, b, note(0, 2, 0), 100, 0);
}

#[test(should_fail_with = "note is not in the tree")]
fn another_key() {
    let a = note(100, 11, 5);
    let stolen = Input { amount: 100, spend_key: 12, blinding: 99, index: 5, siblings: SIBLINGS };
    run(root_for(a), 0, 0, stolen, note(0, 2, 0), 100, 0);
}

#[test]
fn hashes_match_circomlib() {
    // Known answers of the reference implementation (Poseidon over BN254, inputs 1, 2).
    assert(poseidon::poseidon::bn254::hash_2([1, 2]) == 0x115cc0f5e7d690413df64c6b9662e9cf2a3617f2743245519e19607a4417189a);
}
