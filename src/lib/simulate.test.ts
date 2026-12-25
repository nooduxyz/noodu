import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { encodeErrorResult } from "viem";
import { ALL_ERRORS, ChainError } from "@/lib/client";
import { readCsv } from "@/lib/csv";
import { draft, takeDraft } from "@/lib/draft";
import { checkBatch } from "@/lib/relay";
import { PLAY_BALANCE, askPool, askVerifier, makeExample, makePayout, opens, rootSlot, tooMuch } from "@/lib/simulate";
import { EXAMPLE_PREFIX, decodeAddress, keysFrom, newSeed } from "@/lib/zk/keys";
import { oneDigitChanged, publicInputs } from "@/lib/zk/transaction";

const PROOF = `0x${"ab".repeat(4000)}` as const;
const YES = `0x${"1".padStart(64, "0")}`;
const revert = (errorName: string) => new ChainError("execution reverted", encodeErrorResult({ abi: ALL_ERRORS, errorName } as never), true);

test("example addresses cannot be paid: every reader of real addresses refuses them, also with the prefix rewritten", async () => {
  const { csv } = await makeExample();
  const example = csv.split("\n")[1].split(",")[0];
  assert.ok(decodeAddress(example, EXAMPLE_PREFIX));
  assert.equal(decodeAddress(example), null);
  assert.equal(decodeAddress(example.replace(EXAMPLE_PREFIX, "noodu")), null);
  const real = readCsv(csv);
  assert.equal(real.rows.length, 0);
  assert.equal(real.problems.length, 3);
  assert.match(real.problems[0].text, /cannot be paid/);
  const sim = readCsv(csv, EXAMPLE_PREFIX);
  assert.deepEqual([sim.problems.length, sim.rows.length, sim.total], [0, 3, 305_500_000n]);
});

test("the simulation takes no real address, and no more than one payout of its balance", async () => {
  const real = readCsv(`${(await keysFrom(newSeed())).text},1`, EXAMPLE_PREFIX);
  assert.match(real.problems[0].text, /real NOODU address/);
  const { rows } = readCsv((await makeExample()).csv, EXAMPLE_PREFIX);
  assert.equal(tooMuch(rows, PLAY_BALANCE), null);
  assert.match(tooMuch(rows, PLAY_BALANCE + 1n)!, /does not cover/);
  assert.match(tooMuch(Array(16).fill(rows[0]), 1n)!, /at most 15/);
});

test("each example person opens one envelope, a stranger none, and the money adds up", async () => {
  const { csv, people } = await makeExample();
  const file = readCsv(csv, EXAMPLE_PREFIX);
  const { payer, built } = await makePayout(file.rows);
  assert.equal(built.sealed.length, 16);
  assert.equal(publicInputs(built).length, 22);
  for (let i = 0; i < 3; i++) assert.deepEqual((await opens(people[i], built)).map((n) => [n.amount, n.memo]), [[file.rows[i].amount, file.rows[i].memo]]);
  assert.deepEqual((await opens(payer, built)).map((n) => n.amount), [PLAY_BALANCE - file.total]);
  assert.equal((await opens(await keysFrom(newSeed()), built)).length, 0);
});

test("one digit is changed and nothing else", () => {
  const other = oneDigitChanged(PROOF);
  assert.equal(other.length, PROOF.length);
  assert.equal([...other].filter((c, i) => c !== PROOF[i]).length, 1);
});

test("silence, an odd answer or an address without code never counts as accepted", async () => {
  const { built } = await makePayout(readCsv((await makeExample()).csv, EXAMPLE_PREFIX).rows);
  const says = (r: unknown) => async () => r;
  const fails = (e: Error) => async () => Promise.reject(e);
  assert.equal((await askVerifier(built, PROOF, says(YES))).is, "accepted");
  assert.equal((await askVerifier(built, PROOF, says(`0x${"0".repeat(64)}`))).is, "refused");
  assert.deepEqual(await askVerifier(built, PROOF, fails(revert("SumcheckFailed"))), { is: "refused", error: "SumcheckFailed" });
  for (const r of ["0x", null, undefined, "0x01"]) assert.equal((await askVerifier(built, PROOF, says(r))).is, "none");
  for (const e of [new Error("offline"), new ChainError("Too Many Requests"), new ChainError("reverted", "0xdeadbeef", true)]) assert.equal((await askVerifier(built, PROOF, fails(e))).is, "none");
  // No code at the address: both questions come back empty.
  const nobody = await askPool(built, PROOF, says("0x"));
  assert.deepEqual([nobody.now.is, nobody.told.is], ["accepted", "none"]);
});

test("the pool is asked as it is first, then with one pretended value and nothing else", async () => {
  const { built } = await makePayout(readCsv((await makeExample()).csv, EXAMPLE_PREFIX).rows);
  const asked: unknown[][] = [];
  const r = await askPool(built, PROOF, async (p) => {
    asked.push(p);
    if (p.length < 3) throw revert("UnknownRoot");
    return "0x";
  });
  assert.deepEqual(r, { now: { is: "refused", error: "UnknownRoot" }, told: { is: "accepted" } });
  assert.deepEqual(asked[0][0], asked[1][0]);
  const pretended = Object.values(asked[1][2] as Record<string, { stateDiff: Record<string, string> }>);
  assert.deepEqual(pretended, [{ stateDiff: { [rootSlot(built.root)]: YES } }]);
  // This site's own relay keeps refusing such questions.
  for (const params of asked) assert.ok("error" in checkBatch([{ method: "eth_call", params }]));
});

test("the simulation has no way to send: neither file reaches the wallet, the engine or a payment", () => {
  for (const f of ["../components/app/SimulationPanel.tsx", "./simulate.ts"]) {
    const imports = [...readFileSync(new URL(f, import.meta.url), "utf8").matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
    assert.ok(imports.length > 5);
    for (const i of imports) assert.doesNotMatch(i, /wallet|engine$|jobs|SendPanel|JobView|parts$/i, f);
  }
});

test("an amount typed on the home page reaches only the page it was typed for", () => {
  Object.assign(draft, { amount: "321", page: "/payout" });
  assert.equal(takeDraft("/withdraw"), "");
  assert.equal(takeDraft("/payout"), "");
  Object.assign(draft, { amount: "321", page: "/payout" });
  assert.equal(takeDraft("/payout"), "321");
  assert.equal(takeDraft("/payout"), "");
});
