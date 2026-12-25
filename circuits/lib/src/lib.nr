//! The rules of one NOODU transaction, shared by both circuits.
//!
//! A note is (amount, owner, blinding). The pool only ever sees its commitment. Spending a note publishes its nullifier, which
//! depends on the note, on its place in the tree and on the owner's key, so the same note can never be spent twice.
use poseidon::poseidon::bn254::{hash_1, hash_2, hash_4};

pub global TREE_DEPTH: u32 = 20;
pub global INPUTS: u32 = 2;

// Tags keep the two four-input hashes apart.
global TAG_NOTE: Field = 1;
global TAG_SPEND: Field = 2;

pub fn owner_of(spend_key: Field) -> Field {
    hash_1([spend_key])
}

pub fn commitment_of(amount: u64, owner: Field, blinding: Field) -> Field {
    hash_4([TAG_NOTE, amount as Field, owner, blinding])
}

pub fn nullifier_of(commitment: Field, index: Field, spend_key: Field) -> Field {
    hash_4([TAG_SPEND, commitment, index, spend_key])
}

pub fn root_of(leaf: Field, index_bits: [bool; TREE_DEPTH], siblings: [Field; TREE_DEPTH]) -> Field {
    let mut node = leaf;
    for level in 0..TREE_DEPTH {
        let (left, right) = if index_bits[level] {
            (siblings[level], node)
        } else {
            (node, siblings[level])
        };
        node = hash_2([left, right]);
    }
    node
}

pub struct Input {
    pub amount: u64,
    pub spend_key: Field,
    pub blinding: Field,
    pub index: Field,
    pub siblings: [Field; TREE_DEPTH],
}

pub struct Output {
    pub amount: u64,
    pub owner: Field,
    pub blinding: Field,
}

/// Checks a whole transaction:
/// 1. every input with an amount is in the tree and belongs to the prover,
/// 2. the published nullifiers and commitments are the real ones,
/// 3. nothing is created or lost: inputs + deposit = outputs + withdrawal.
/// Every amount is a u64, and the sums are done on field elements, where at most 17 of them can never wrap around.
pub fn check_transaction<let OUTPUTS: u32>(
    root: Field,
    public_in: u64,
    public_out: u64,
    nullifiers: [Field; INPUTS],
    commitments: [Field; OUTPUTS],
    inputs: [Input; INPUTS],
    outputs: [Output; OUTPUTS],
) {
    let mut total_in = public_in as Field;
    for i in 0..INPUTS {
        let note = inputs[i];
        // Also proves that the index has no more than TREE_DEPTH bits.
        let index_bits: [bool; TREE_DEPTH] = note.index.to_le_bits();
        let commitment = commitment_of(note.amount, owner_of(note.spend_key), note.blinding);
        // An input of zero is padding: it adds nothing, so it does not have to exist.
        if note.amount != 0 {
            assert(root_of(commitment, index_bits, note.siblings) == root, "note is not in the tree");
        }
        assert(nullifiers[i] == nullifier_of(commitment, note.index, note.spend_key), "wrong nullifier");
        total_in += note.amount as Field;
    }
    assert(nullifiers[0] != nullifiers[1], "same note twice");

    let mut total_out = public_out as Field;
    for i in 0..OUTPUTS {
        let note = outputs[i];
        assert(commitments[i] == commitment_of(note.amount, note.owner, note.blinding), "wrong commitment");
        total_out += note.amount as Field;
    }
    assert(total_in == total_out, "amounts do not match");
}

mod tests;
