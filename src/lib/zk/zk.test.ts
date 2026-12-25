import { bech32m } from "@scure/base";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { P } from "@/lib/zk/field";
import { commitmentOf, hashPair, nullifierOf } from "@/lib/zk/hash";
import { decodeAddress, encodeAddress, keysFrom, newSeed } from "@/lib/zk/keys";
import { ENVELOPE_BYTES, open, seal } from "@/lib/zk/note";
import { nodeProver } from "@/lib/zk/node";
import { build, contextOf, OUTPUTS, type OwnedNote } from "@/lib/zk/transaction";
import { NoteTree } from "@/lib/zk/tree";

const where = { chainId: 4663, pool: "0x00000000000000000000000000000000000000aa" as const };
const account = "0x00000000000000000000000000000000000000bb" as const;
let prover: Awaited<ReturnType<typeof nodeProver>>;
before(async () => {
  prover = await nodeProver({ wasm: true, threads: 4 });
});
after(() => prover.close());

test("Poseidon gives the published circomlib answer", () => {
  assert.equal(hashPair(1n, 2n), 0x115cc0f5e7d690413df64c6b9662e9cf2a3617f2743245519e19607a4417189an);
});

test("keys come only from the seed, and an address survives a round trip", async () => {
  const seed = newSeed();
  const a = await keysFrom(seed);
  const b = await keysFrom(seed);
  assert.equal(a.text, b.text);
  assert.match(a.text, /^noodu1[a-z0-9]+$/);
  const old = bech32m.encode("noodutest", bech32m.decode(a.text as `noodu1${string}`, 200).words, 200);
  assert.equal(decodeAddress(old), null, "an address of another network");
  assert.deepEqual(decodeAddress(a.text), a.address);
  assert.equal(encodeAddress(decodeAddress(a.text)!), a.text);
  assert.notEqual((await keysFrom(newSeed())).text, a.text);
});

test("one wrong character in an address is refused", async () => {
  const { text } = await keysFrom(newSeed());
  for (let i = 10; i < text.length; i += 7) {
    const other = text[i] === "q" ? "p" : "q";
    assert.equal(decodeAddress(text.slice(0, i) + other + text.slice(i + 1)), null);
  }
  assert.equal(decodeAddress("0x00000000000000000000000000000000000000aa"), null);
  assert.equal(decodeAddress(""), null);
});

test("an envelope opens only for its receiver, and not when changed", async () => {
  const me = await keysFrom(newSeed());
  const other = await keysFrom(newSeed());
  const s = await seal(me.address, 1234n, "invoice 7");
  assert.equal(s.envelope.length, ENVELOPE_BYTES);
  const got = await open(me, s.commitment, s.envelope);
  assert.equal(got?.amount, 1234n);
  assert.equal(got?.memo, "invoice 7");
  assert.equal(await open(other, s.commitment, s.envelope), null);
  assert.equal(await open(me, s.commitment + 1n, s.envelope), null);
  const bent = s.envelope.slice();
  bent[60] ^= 1;
  assert.equal(await open(me, s.commitment, bent), null);
  await assert.rejects(seal(me.address, 1n << 64n));
  await assert.rejects(seal(me.address, 1n, "x".repeat(33)));
});

test("tree: every sibling path leads to the root, and late groups change old paths correctly", () => {
  const t = new NoteTree();
  const empty = t.root;
  const groups = [[1n, 2n], Array.from({ length: 16 }, (_, i) => BigInt(i + 3)), [77n, 78n]];
  const check = (leaf: bigint, index: number) => {
    let n = leaf;
    t.siblings(index).forEach((s, l) => (n = (index >> l) & 1 ? hashPair(s, n) : hashPair(n, s)));
    assert.equal(n, t.root);
  };
  for (const g of groups) {
    t.addGroup(g);
    assert.notEqual(t.root, empty);
    groups.slice(0, t.size).forEach((x, k) => x.forEach((leaf, i) => check(leaf, k * 16 + i)));
  }
});

test("the context changes with every part of the transaction", () => {
  const base = contextOf(where, "withdraw", account, 5n, "0x01");
  assert.ok(base < P);
  for (const other of [
    contextOf({ ...where, chainId: 46630 }, "withdraw", account, 5n, "0x01"),
    contextOf({ ...where, pool: account }, "withdraw", account, 5n, "0x01"),
    contextOf(where, "exit", account, 5n, "0x01"),
    contextOf(where, "withdraw", where.pool, 5n, "0x01"),
    contextOf(where, "withdraw", account, 6n, "0x01"),
    contextOf(where, "withdraw", account, 5n, "0x02"),
  ])
    assert.notEqual(other, base);
});

test("deposit, payout to fifteen people and withdrawal prove and verify with the WebAssembly prover", async () => {
  const team = await keysFrom(newSeed());
  const people = await Promise.all(Array.from({ length: 15 }, () => keysFrom(newSeed())));
  const tree = new NoteTree();
  const deposit = await build({ where, action: "deposit", keys: team, tree, spend: [], pay: [], account, amount: 1000n });
  assert.ok((await prover.prove(deposit)).length > 1000);
  tree.addGroup(deposit.commitments.map(BigInt));
  const at = deposit.sealed.findIndex((s) => s.note.amount === 1000n);
  const mine: OwnedNote = { ...deposit.sealed[at].note, commitment: deposit.sealed[at].commitment, index: at };

  const pay = people.map((p, i) => ({ to: p.address, amount: BigInt(i + 1), memo: `row ${i}` }));
  const payout = await build({ where, action: "payout", keys: team, tree, spend: [mine], pay });
  assert.equal(payout.commitments.length, OUTPUTS.payout);
  assert.equal(payout.nullifiers[0], `0x${nullifierOf(mine.commitment, BigInt(at), team.spendKey).toString(16).padStart(64, "0")}`);
  await prover.prove(payout);
  tree.addGroup(payout.commitments.map(BigInt));

  const envelope = (i: number) => Uint8Array.from(Buffer.from(payout.notes.slice(2 + i * ENVELOPE_BYTES * 2, 2 + (i + 1) * ENVELOPE_BYTES * 2), "hex"));
  let found = 0;
  for (let i = 0; i < 16; i++) {
    const n = await open(people[4], BigInt(payout.commitments[i]), envelope(i));
    if (!n) continue;
    found++;
    assert.equal(n.amount, 5n);
    assert.equal(n.memo, "row 4");
    const w = await build({ where, action: "withdraw", keys: people[4], tree, spend: [{ ...n, commitment: BigInt(payout.commitments[i]), index: 16 + i }], pay: [], account, amount: 3n });
    await prover.prove(w);
    assert.equal(commitmentOf(2n, n.owner, w.sealed.find((s) => s.note.amount === 2n)!.note.blinding), w.sealed.find((s) => s.note.amount === 2n)!.commitment);
  }
  assert.equal(found, 1);
});

test("a witness that breaks a rule cannot be proven", async () => {
  const me = await keysFrom(newSeed());
  const tree = new NoteTree();
  const d = await build({ where, action: "deposit", keys: me, tree, spend: [], pay: [], account, amount: 10n });
  const richer = structuredClone(d.witness) as { public_in: string };
  richer.public_in = "0x0b";
  await assert.rejects(prover.prove({ ...d, witness: richer }), /amounts do not match/);
  const fake: OwnedNote = { amount: 9n, owner: me.address.owner, blinding: 4n, memo: "", commitment: commitmentOf(9n, me.address.owner, 4n), index: 0 };
  tree.addGroup(d.commitments.map(BigInt));
  const w = await build({ where, action: "withdraw", keys: me, tree, spend: [fake], pay: [], account, amount: 9n });
  await assert.rejects(prover.prove(w), /not in the tree/);
});
