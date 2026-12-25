import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { storageKey } from "@/config/storage";
import { makeReceipt, type Receipt } from "@/lib/receipt";
import { hex32 } from "@/lib/zk/field";
import { keysFrom, newSeed, type Keys } from "@/lib/zk/keys";
import { seal } from "@/lib/zk/note";
import { NoteTree } from "@/lib/zk/tree";

/*
 * Notes taken from receipts, in the real engine. Each import of the engine under another name is a tab of its own: own memory, same
 * storage, same locks. The chain gives no list, so the tabs read the site's copy, and the contract confirms it.
 */
const POOL = `0x${"ab".repeat(20)}`;
process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL = "http://127.0.0.1:1";
process.env.NEXT_PUBLIC_NOODU_LOCAL = [POOL, `0x${"cd".repeat(20)}`, `0x${"ef".repeat(20)}`, "1"].join(",");

const kept = new Map<string, string>();
class Store {
  getItem(k: string) { return kept.get(k) ?? null; }
  setItem(k: string, v: string) { kept.set(k, v); (this as Record<string, unknown>)[k] = v; }
  removeItem(k: string) { kept.delete(k); delete (this as Record<string, unknown>)[k]; }
}
let store = new Store();
const page = new EventTarget();
Object.assign(globalThis, { window: page });
Object.defineProperty(globalThis, "localStorage", { get: () => store, configurable: true });

type Engine = typeof import("./engine");
let n = 0;
const tab = async (): Promise<Engine> => (await import(`./engine.ts?tab=${++n}`)) as Engine;
const other = (key: string | null) => page.dispatchEvent(Object.assign(new Event("storage"), { key }));

const seedA = newSeed();
let me: Keys;
let receipts: Receipt[];
beforeEach(async () => {
  store = new Store();
  kept.clear();
  me = await keysFrom(seedA);
  receipts = [];
  const tree = new NoteTree();
  const events: object[] = [];
  for (const [i, amount] of [1n, 2n, 4n].entries()) {
    const s = await seal(me.address, amount, `m${i}`);
    receipts.push(makeReceipt({ pool: POOL, address: me.text, amount, memo: `m${i}`, blinding: s.note.blinding, commitment: s.commitment }));
    const commitments = [hex32(s.commitment), hex32(BigInt(1000 + i))];
    tree.addGroup(commitments.map(BigInt));
    const junk = Array.from(crypto.getRandomValues(new Uint8Array(240)), (b) => b.toString(16).padStart(2, "0")).join("");
    events.push({ group: i, action: 1, account: `0x${"0".repeat(40)}`, amount: "0", nullifiers: [hex32(BigInt(2 * i + 1)), hex32(BigInt(2 * i + 2))], commitments, notes: `0x${junk}`, tx: hex32(BigInt(i + 7)), block: i + 1 });
  }
  const { encodeFunctionData } = await import("viem");
  const { POOL_ABI } = await import("./pool");
  const answers = new Map([["groupCount", hex32(3n)], ["root", hex32(tree.root)], ["held", hex32(0n)]].map(([fn, v]) => [encodeFunctionData({ abi: POOL_ABI, functionName: fn } as never) as string, v]));
  globalThis.fetch = (async (url: string, init?: { body?: string }) => {
    const json = (v: unknown) => new Response(JSON.stringify(v));
    if (url.startsWith("/api/events")) return json({ deployed: true, pool: POOL, total: 3, events, exits: [], behind: false });
    const q = JSON.parse(init?.body ?? "{}");
    if (q.method === "eth_blockNumber") return json({ id: 1, result: "0x9" });
    if (q.method === "eth_call") return json({ id: 1, result: answers.get(q.params[0].data) });
    return json({ id: 1, error: { code: -32602, message: "Archive requests require a personal token" } });
  }) as typeof fetch;
});
const opened = async () => {
  const t = await tab();
  await t.openKey(seedA.slice());
  await t.sync();
  return t;
};
const fresh = async () => (await opened()).getSnapshot().balance;

test("two receipts, one after the other in one tab, and quickly one after the other: both stay", async () => {
  const t = await opened();
  assert.equal(t.getSnapshot().balance, 0n);
  assert.deepEqual(await Promise.all([t.takeReceipt(receipts[0]), t.takeReceipt(receipts[1])]), ["added", "added"]);
  assert.equal(t.getSnapshot().balance, 3n);
  assert.equal(await t.takeReceipt(receipts[1]), "had");
  assert.equal(await fresh(), 3n);
});

test("two tabs take different receipts, at the same time and later: neither loses the other's", async () => {
  const [a, b] = [await opened(), await opened()];
  assert.deepEqual(await Promise.all([a.takeReceipt(receipts[0]), b.takeReceipt(receipts[1])]), ["added", "added"]);
  assert.equal(await fresh(), 3n);
  assert.equal(await a.takeReceipt(receipts[2]), "added");
  assert.equal(await fresh(), 7n);
});

test("a tab shows what another tab took, and drops what another tab removed", async () => {
  const [a, b] = [await opened(), await opened()];
  await a.takeReceipt(receipts[0]);
  const name = [...kept.keys()].find((k) => k.startsWith(storageKey("note", "")))!;
  other(name);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(b.getSnapshot().balance, 1n);
  await a.removeAllRecords();
  other(null);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(b.getSnapshot().balance, 0n);
});

test("the key is locked or changed while a receipt is being stored: it is kept for its own key and not shown to the next one", async () => {
  const seedB = newSeed();
  for (const next of [null, seedB]) {
    kept.clear();
    store = new Store();
    const t = await opened();
    const real = crypto.subtle.encrypt.bind(crypto.subtle);
    crypto.subtle.encrypt = (async (...args: Parameters<typeof real>) => {
      crypto.subtle.encrypt = real;
      t.closeKey(); // wipes the seed in memory
      if (next) await t.openKey(next.slice());
      return real(...args);
    }) as typeof real;
    assert.equal(await t.takeReceipt(receipts[0]), "locked");
    assert.equal(t.getSnapshot().balance, 0n);
    assert.equal(t.takenReceipts().length, 0);
    assert.equal(await fresh(), 1n);
  }
});

test("the key is wiped while the lock is awaited: nothing is written with an empty key", async () => {
  const t = await opened();
  await t.takeReceipt(receipts[0]);
  const later = t.takeReceipt(receipts[1]);
  t.closeKey();
  await later;
  assert.ok((await fresh()) >= 1n, "the first receipt is still there");
});

test("a stored list that does not open is never written over", async () => {
  const t = await opened();
  await t.takeReceipt(receipts[0]);
  const name = [...kept.keys()].find((k) => k.startsWith(storageKey("note", "")))!;
  store.setItem(name, `${kept.get(name)!.slice(0, -4)}0000`);
  const damaged = kept.get(name);
  await assert.rejects(t.takeReceipt(receipts[1]), /could not be read/);
  assert.equal(kept.get(name), damaged);
});

test("removing everything: taken payments are counted apart and their receipts can be saved first", async () => {
  const t = await opened();
  assert.deepEqual([t.countRecords(), t.countTaken()], [0, 0]);
  await t.takeReceipt(receipts[0]);
  await t.takeReceipt(receipts[1]);
  assert.deepEqual([t.countRecords(), t.countTaken()], [0, 1]); // one list for this key
  assert.deepEqual(t.takenReceipts(), receipts.slice(0, 2));
  await t.removeAllRecords();
  assert.equal(t.countTaken(), 0);
  assert.equal(await fresh(), 0n, "the key alone does not bring them back");
});
