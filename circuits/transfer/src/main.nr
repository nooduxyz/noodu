use noodu_lib::{check_transaction, Input, INPUTS, Output};

global OUTPUTS: u32 = 2;

// Deposit, private send to one person, withdrawal: two notes in, two notes out.
// `context` is a hash of everything else the transaction says (chain, pool, action, account, encrypted notes). It is a public input,
// so a proof made for one receiver is worthless with another.
fn main(
    root: pub Field,
    public_in: pub u64,
    public_out: pub u64,
    context: pub Field,
    nullifiers: pub [Field; INPUTS],
    commitments: pub [Field; OUTPUTS],
    inputs: [Input; INPUTS],
    outputs: [Output; OUTPUTS],
) {
    // Uses the context in a constraint, so no compiler can drop it.
    assert(context * context == context.pow_32(2));
    check_transaction(root, public_in, public_out, nullifiers, commitments, inputs, outputs);
}
