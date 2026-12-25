import { poseidon1, poseidon2, poseidon4 } from "poseidon-lite";

/* The hashes of circuits/lib/src/lib.nr. Poseidon over BN254 with the circomlib constants, from poseidon-lite. */
const TAG_NOTE = 1n;
const TAG_SPEND = 2n;

export const ownerOf = (spendKey: bigint) => poseidon1([spendKey]);
export const commitmentOf = (amount: bigint, owner: bigint, blinding: bigint) => poseidon4([TAG_NOTE, amount, owner, blinding]);
export const nullifierOf = (commitment: bigint, index: bigint, spendKey: bigint) => poseidon4([TAG_SPEND, commitment, index, spendKey]);
export const hashPair = (left: bigint, right: bigint) => poseidon2([left, right]);
