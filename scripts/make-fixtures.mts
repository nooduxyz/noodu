// Real proofs for the forge tests: contracts/test/fixtures/proofs.json. The proofs name chain 4663 and the pool that the test
// deploys from a fixed account, so they are tied to exactly that pool.
//   npx tsx scripts/make-fixtures.mts
import { mkdirSync, writeFileSync } from "node:fs";
import { encodeAbiParameters, getContractAddress } from "viem";
import { keysFrom, newSeed } from "../src/lib/zk/keys";
import { nodeProver } from "../src/lib/zk/node";
import { build, contextOf, type Action, type Built, type OwnedNote, type Payee } from "../src/lib/zk/transaction";
import { NoteTree } from "../src/lib/zk/tree";
import type { Keys } from "../src/lib/zk/keys";

const DEPLOYER = "0x00000000000000000000000000000000000d0d0d" as const;
const ALICE = "0x000000000000000000000000000000000000a11c" as const;
const BOB = "0x0000000000000000000000000000000000000b0b" as const;
const where = { chainId: 4663, pool: getContractAddress({ from: DEPLOYER, nonce: 0n }) };
const USD = 1_000_000n;

const p = await nodeProver();
const tree = new NoteTree();
const team = await keysFrom(newSeed());
const people = await Promise.all(Array.from({ length: 15 }, () => keysFrom(newSeed())));
const out: Record<string, unknown> = { deployer: DEPLOYER, alice: ALICE, bob: BOB, pool: where.pool };

async function make(name: string, o: { action: Action; keys: Keys; spend: OwnedNote[]; pay?: Payee[]; account?: `0x${string}`; amount?: bigint }, add: boolean) {
  const b = await build({ where, tree, pay: [], ...o });
  const proof = await p.prove(b);
  if (add) tree.addGroup(b.commitments.map(BigInt));
  const n = b.circuit === "payout" ? 16 : 2;
  const encoded = encodeAbiParameters(
    [{ type: "tuple", components: [{ name: "root", type: "bytes32" }, { name: "nullifiers", type: "bytes32[2]" }, { name: "commitments", type: `bytes32[${n}]` as "bytes32[2]" }, { name: "notes", type: "bytes" }, { name: "proof", type: "bytes" }] }],
    [{ root: b.root, nullifiers: b.nullifiers as never, commitments: b.commitments as never, notes: b.notes, proof }],
  );
  const context = `0x${contextOf(where, o.action, o.account ?? "0x0000000000000000000000000000000000000000", o.amount ?? 0n, b.notes).toString(16).padStart(64, "0")}`;
  out[name] = { data: encoded, amount: Number(o.amount ?? 0n), account: o.account ?? "0x0000000000000000000000000000000000000000", context, rootAfter: `0x${tree.root.toString(16).padStart(64, "0")}` };
  return b;
}
const mine = (b: Built, group: number, owner: bigint): OwnedNote[] => b.sealed.flatMap((s, i) => (s.note.owner === owner && s.note.amount > 0n ? [{ ...s.note, commitment: s.commitment, index: group * 16 + i }] : []));

const deposit = await make("deposit", { action: "deposit", keys: team, spend: [], account: ALICE, amount: 500n * USD }, true);
const [money] = mine(deposit, 0, team.address.owner);
const pay = people.map((k, i) => ({ to: k.address, amount: BigInt(i + 1) * USD, memo: `row ${i + 1}` }));
// Two different transactions that spend the same note. Only one of them can ever land.
const paid = await make("payout", { action: "payout", keys: team, spend: [money], pay }, false);
await make("payoutAgain", { action: "withdraw", keys: team, spend: [money], account: BOB, amount: 500n * USD }, false);
tree.addGroup(paid.commitments.map(BigInt));
(out.payout as { rootAfter: string }).rootAfter = `0x${tree.root.toString(16).padStart(64, "0")}`;
const [change] = mine(paid, 1, team.address.owner);
const [fifth] = mine(paid, 1, people[4].address.owner);
await make("withdraw", { action: "withdraw", keys: people[4], spend: [fifth], account: BOB, amount: 5n * USD }, true);
await make("send", { action: "send", keys: team, spend: [change], pay: [{ to: people[0].address, amount: 100n * USD }] }, true);
const [first] = mine(paid, 1, people[0].address.owner);
await make("exit", { action: "exit", keys: people[0], spend: [first], account: BOB, amount: 1n * USD }, false);
await p.close();
mkdirSync(new URL("../contracts/test/fixtures/", import.meta.url), { recursive: true });
writeFileSync(new URL("../contracts/test/fixtures/proofs.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
console.log("fixtures written for pool", where.pool);
process.exit(0);
