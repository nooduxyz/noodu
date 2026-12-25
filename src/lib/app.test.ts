import assert from "node:assert/strict";
import { test } from "node:test";
import { ChainError, explain } from "@/lib/client";
import creation from "@/lib/contracts/creation.json";
import { RULES, USDG } from "@/config/contracts";
import { storageKey } from "@/config/storage";
import { creationInput, type Creation } from "@/lib/deploy";
import { parseAmount, showAmount } from "@/lib/amount";
import { readCsv, records } from "@/lib/csv";
import { countTransactions, nextStep } from "@/lib/plan";
import { checkReceipt, makeReceipt } from "@/lib/receipt";
import { createVault, openBox, openRecord, readBox, sealRecord } from "@/lib/vault";
import { keysFrom, newSeed } from "@/lib/zk/keys";
import { seal } from "@/lib/zk/note";
import type { OwnedNote } from "@/lib/zk/transaction";

const note = (amount: bigint, index: number): OwnedNote => ({ amount, index, owner: 1n, blinding: 1n, memo: "", commitment: BigInt(index) });

test("amounts", () => {
  assert.equal(parseAmount("1250.5"), 1_250_500_000n);
  assert.equal(parseAmount(" 0.000001 "), 1n);
  for (const bad of ["1,250", "1e3", "-1", "1.0000001", "", ".5", "0x10", "1 000"]) assert.equal(parseAmount(bad), null, bad);
  assert.equal(showAmount(1_250_500_000n), "1,250.50");
  assert.equal(showAmount(1n), "0.000001");
  assert.equal(showAmount(1_000_000_000_000n), "1,000,000");
});

test("csv: header, quotes, separators, and one clear problem per bad line", async () => {
  const a = (await keysFrom(newSeed())).text;
  const b = (await keysFrom(newSeed())).text;
  const ok = readCsv(`\ufeffaddress,amount,memo\r\n${a},100,"Design, October"\r\n${b},50.25,\r\n${a},1,again\r\n`);
  assert.deepEqual(ok.problems, []);
  assert.equal(ok.rows.length, 3);
  assert.equal(ok.rows[0].memo, "Design, October");
  assert.equal(ok.total, 151_250_000n);
  assert.equal(ok.repeated, 1);
  assert.equal(readCsv(`${a};5;x`).rows.length, 1);
  const typo = a.slice(0, -1) + (a.endsWith("q") ? "p" : "q");
  const bad = readCsv([`0x${"a".repeat(40)},5`, `${typo},5`, `${a},"1,000"`, `${a},0`, `${a},5,${"m".repeat(33)}`, `${a},5,m,extra`].join("\n"));
  assert.equal(bad.rows.length, 0);
  assert.deepEqual(bad.problems.map((p) => p.line), [1, 2, 3, 4, 5, 6]);
  assert.match(bad.problems[0].text, /wallet address/);
  assert.equal(readCsv("").problems.length, 1);
  assert.match(readCsv(Array(151).fill(`${a},1`).join("\n")).problems[0].text, /limit is 150/);
  assert.deepEqual(records('a,"b\nc"\nd,e').map((r) => r.line), [1, 3]);
});

test("csv: capitals become one spelling, a point before three digits is pointed out, hidden characters are refused", async () => {
  const a = (await keysFrom(newSeed())).text;
  const r = readCsv(`${a.toUpperCase()},1.250\n${a},2`);
  assert.deepEqual([r.rows[0].address, r.repeated, r.unclear, r.rows[0].amount], [a, 1, "1.250", 1_250_000n]);
  assert.equal(readCsv(`${a},1.25\n${a},1000.500`).unclear, null);
  for (const c of ["\u202e", "\u200b", "\u2066", "\ufeff"]) assert.equal(readCsv(`${a},1,a${c}b`).problems.length, 1);
  assert.equal(readCsv(`${a},1,Résumé 日本`).problems.length, 0);
});

test("plan: smallest single note, then a pair, then merges", () => {
  const notes = [note(5n, 0), note(100n, 1), note(20n, 2)];
  assert.deepEqual(nextStep(notes, 10n)?.spend.map((n) => n.index), [2]);
  assert.deepEqual(nextStep(notes, 110n)?.spend.map((n) => n.index), [1, 2]);
  assert.equal(nextStep(notes, 125n)?.kind, "merge");
  assert.equal(nextStep(notes, 126n), null);
  assert.equal(countTransactions(notes, [125n]), 2);
  assert.equal(countTransactions([note(100n, 1)], [30n, 30n, 40n]), 3);
  assert.equal(countTransactions([note(100n, 1)], [30n, 71n]), null);
  assert.equal(countTransactions(Array.from({ length: 8 }, (_, i) => note(1n, i)), [8n]), 7);
});

test("key file: opens with its password only, and refuses changes", async () => {
  const { box, seed, keys } = await createVault("correct horse battery");
  const back = readBox(JSON.stringify(box))!;
  const opened = await openBox(back, "correct horse battery");
  assert.deepEqual(opened, seed);
  assert.equal((await keysFrom(opened!)).text, keys.text);
  assert.equal(await openBox(back, "correct horse batterx"), null);
  assert.equal(await openBox({ ...back, rounds: back.rounds - 1 }, "correct horse battery"), null);
  assert.equal(readBox(JSON.stringify({ ...box, network: "other" })), null);
  assert.equal(readBox("{}"), null);
  await assert.rejects(createVault("short"));
  assert.ok(!JSON.stringify(box).includes(Buffer.from(seed).toString("hex")));
});

test("payout records open only with the same seed", async () => {
  const seed = newSeed();
  const sealed = await sealRecord(seed, { a: 1 });
  assert.deepEqual(await openRecord(seed, sealed), { a: 1 });
  assert.equal(await openRecord(newSeed(), sealed), null);
});

test("receipt: a true one passes; any change to address, amount, pool, chain or number fails", async () => {
  const pool = `0x${"1".repeat(40)}`;
  const me = await keysFrom(newSeed());
  const s = await seal(me.address, 5_000_000n, "October");
  const r = makeReceipt({ pool, address: me.text, amount: 5_000_000n, memo: "October", blinding: s.note.blinding, commitment: s.commitment });
  assert.equal(checkReceipt(JSON.stringify(r), pool).ok, true);
  const other = (await keysFrom(newSeed())).text;
  for (const change of [{ amount: "6000000" }, { address: other }, { pool: `0x${"2".repeat(40)}` }, { chainId: 46630 }, { blinding: r.commitment }, { commitment: r.blinding }, { amount: "-1" }])
    assert.equal(checkReceipt(JSON.stringify({ ...r, ...change }), pool).ok, false, JSON.stringify(change));
  assert.equal(checkReceipt("no", pool).ok, false);
});

test("a refusal of the verifier reads as plain words", () => {
  assert.equal(explain(new ChainError("execution reverted", "0x9fc3a218", true)), "The contract refused the proof. Nothing moved.");
  assert.match(explain({ code: 4001 }), /declined/);
});

test("deployment input: libraries first, every link filled, the pool gets USDG and its verifiers", () => {
  const list = creation as unknown as Creation[];
  const at: Record<string, string> = {};
  assert.throws(() => creationInput(list.find((c) => c.name === "NooduPool")!, at), /first/);
  list.forEach((c, i) => {
    const input = creationInput(c, at);
    assert.match(input, /^0x[0-9a-f]+$/i);
    at[c.name] = `0x${String(i + 1).repeat(40)}`;
  });
  assert.equal(list.length, 6);
  assert.ok(creationInput(list[5], at).endsWith([USDG.slice(2).toLowerCase(), "4".repeat(40), "5".repeat(40)].map((d) => d.padStart(64, "0")).join("")));
});

test("what the issuer of USDG can do reads as plain words", () => {
  assert.match(explain(new ChainError("execution reverted", "0xab35696f", true)), /paused the token/);
  assert.match(explain(new ChainError("execution reverted", "0x1fd1cc44", true)), /frozen/);
  assert.match(explain(new ChainError("execution reverted", "0x356680b7", true)), /does not hold enough USDG/);
  assert.match(explain(new ChainError("execution reverted", "0x13be252b", true)), /approval is too small/);
});

test("nothing of another network fits here: key files, stored names, limits", async () => {
  const { box } = await createVault("seven quiet harbours");
  assert.equal(readBox(JSON.stringify(box))?.network, "robinhood-chain-4663");
  assert.equal(readBox(JSON.stringify({ ...box, network: "robinhood-chain-testnet" })), null);
  assert.equal(storageKey("key"), "pp1-4663.key");
  assert.deepEqual([RULES.maxDeposit, RULES.maxHeld], [500_000_000n, 10_000_000_000n]);
});
