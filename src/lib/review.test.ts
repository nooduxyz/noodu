import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { CHAIN } from "@/config/brand";
import { poolLogs } from "@/lib/client";
import { readCsv } from "@/lib/csv";
import { TooWide } from "@/lib/feeds/rpc-errors";
import { makeReceipt, noteFromReceipt } from "@/lib/receipt";
import { createVault, lockSeed, openBox, readBox, weakPassword } from "@/lib/vault";
import { bytesToBig } from "@/lib/zk/field";
import { decodeAddress, encodeAddress, keysFrom, newSeed } from "@/lib/zk/keys";
import { open, seal } from "@/lib/zk/note";

/* One test per finding of the review of 25 December 2026. */
const real = globalThis.fetch;
afterEach(() => void (globalThis.fetch = real));

/** What the three public operators really answered to a wide log search on 25 December 2026. */
const DRPC = { code: 35, message: "ranges over 100 blocks are not supported on free plan" };
const PUBLICNODE = { code: -32602, message: "Archive requests require a personal token. Get one at: https://www.allnodes.com/publicnode" };

test("H2: with the official RPC out of reach the event list is given up at once, so the site's copy can take over", async () => {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => {
    asked.push(url);
    if (url.includes("drpc")) return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: DRPC }));
    if (url.includes("publicnode")) return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: PUBLICNODE }));
    throw new TypeError("fetch failed");
  }) as typeof fetch;
  await assert.rejects(poolLogs(1_000_000, 1_864_000), (e) => !(e instanceof TooWide));
  assert.deepEqual([...new Set(asked)], [CHAIN.publicRpc], "endpoints that cannot give a list are not asked for one");
});

test("H2: an own RPC that serves only narrow searches counts as one without logs; a crowded range is still cut", async () => {
  const says = (error: object) => (globalThis.fetch = (async () => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error }))) as typeof fetch);
  for (const e of [DRPC, PUBLICNODE, { code: -32005, message: "Log response size exceeded. Maximum allowed number of requested blocks is 1000" }]) {
    says(e);
    await assert.rejects(poolLogs(1, 900_000), (x) => !(x instanceof TooWide), e.message);
  }
  for (const message of ["logs matched by query exceeds limit of 10000", "query spans 146195833 blocks (1 to 146195833), but only 10000000 are allowed for this request; narrow the block range"]) {
    says({ code: -32602, message });
    await assert.rejects(poolLogs(1, 900_000), TooWide, message);
  }
});

test("H2: the site's server asks its own RPC first for logs, and never the ones without them", async () => {
  const { rpc } = await import("./feeds/rpc");
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => (asked.push(new URL(url).host), new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32000, message: "down" } })))) as typeof fetch;
  const before = process.env.ROBINHOOD_RPC_URL;
  process.env.ROBINHOOD_RPC_URL = "https://own.example";
  try {
    await assert.rejects(rpc("eth_getLogs", [{}]));
  } finally {
    if (before === undefined) delete process.env.ROBINHOOD_RPC_URL;
    else process.env.ROBINHOOD_RPC_URL = before;
  }
  assert.deepEqual(asked, ["own.example", new URL(CHAIN.publicRpc).host]);
});

test("M3: a receipt gives back a note whose envelope is garbage, and only to its owner", async () => {
  const me = await keysFrom(newSeed());
  const s = await seal(me.address, 9_000_000n, "October");
  assert.equal(await open(me, s.commitment, crypto.getRandomValues(new Uint8Array(120))), null);
  const r = makeReceipt({ pool: `0x${"1".repeat(40)}`, address: me.text, amount: 9_000_000n, memo: "October", blinding: s.note.blinding, commitment: s.commitment });
  assert.deepEqual(noteFromReceipt(r, me), { amount: 9_000_000n, owner: me.address.owner, blinding: s.note.blinding, memo: "October", commitment: s.commitment });
  assert.equal(noteFromReceipt(r, await keysFrom(newSeed())), null);
  assert.equal(noteFromReceipt({ ...r, amount: "9000001" }, me), null);
  // The address in the file is only a claim; the commitment decides whose note it is.
  const other = await keysFrom(newSeed());
  assert.equal(noteFromReceipt({ ...r, address: encodeAddress({ owner: me.address.owner, read: other.address.read }) }, me)?.amount, 9_000_000n);
});

test("M4: csv text after a closing quote, an open quote and split thousands are refused with their line", async () => {
  const a = (await keysFrom(newSeed())).text;
  const bad = (text: string, why: RegExp, line = 1) => {
    const r = readCsv(text);
    assert.equal(r.rows.length, 0, text);
    assert.match(r.problems[0].text, why, text);
    assert.equal(r.problems[0].line, line);
  };
  bad(`${a},"10"5`, /quote/);
  bad(`${a},"10" 5,x`, /quote/);
  bad(`${a},"10\n${a},20`, /quote/);
  bad(`${a},1,250`, /1,250.*thousands/);
  bad(`${a},12,250.50`, /12,250\.50.*thousands/);
  bad(`${a},1,250,000`, /thousands/);
  bad(`${a},1,250,October`, /thousands/);
  for (const fine of [`${a},1250`, `${a},1.00,250`, `${a},1,2500`, `${a},1,Room 250`, `${a},"10" ,x`, `${a},"10",x`, `${a};1;250`]) assert.deepEqual(readCsv(fine).problems, [], fine);
});

test("L1: reading keys that nobody can seal for are refused, with the line in the file", async () => {
  const me = await keysFrom(newSeed());
  const p = 2n ** 255n - 19n;
  const eight = [0x00b8495f16056286fdb1329ceb8d09da6ac49ff1fae35616aeb8413b7c7aebe0n, 0x57119fd0dd4e22d8868e1c58c45c44045bef839c55b1d0b1248c50a3bc959c5fn];
  const le = (n: bigint) => Uint8Array.from({ length: 32 }, (_, i) => Number((n >> BigInt(8 * i)) & 255n));
  for (const n of [1n, p - 1n, p, p + 1n, ...eight, ...[0n, 1n, p - 1n, p, p + 1n, ...eight].map((x) => x + 2n ** 255n)]) {
    const read = le(n);
    assert.equal(bytesToBig(read.slice().reverse()), n);
    await assert.rejects(seal({ owner: me.address.owner, read }, 5n));
    const text = encodeAddress({ owner: me.address.owner, read });
    assert.equal(decodeAddress(text), null, String(n));
    assert.deepEqual(readCsv(`${me.text},1\n${text},5`).problems.map((x) => x.line), [2]);
  }
  for (let i = 0; i < 20; i++) {
    const k = await keysFrom(newSeed());
    assert.ok(decodeAddress(k.text));
    await seal(k.address, 1n);
  }
});

test("L4: a new key needs a better password; a key file made before still opens", async () => {
  for (const weak of ["short", "elevenchars", "aaaaaaaaaaaa", "abababababab", "abcabcabcabc", "password1234", "Password12345!", "123456789012", "qwertyuiop12", "noodu123456789", "iloveyou2026", "111122223333"]) assert.ok(weakPassword(weak), weak);
  for (const fine of ["seven quiet harbours", "correct horse battery", "vT9#kq2LmZ!x", "840192756103"]) assert.equal(weakPassword(fine), null, fine);
  await assert.rejects(createVault("password1234"));
  const { box, seed } = await createVault("seven quiet harbours");
  assert.deepEqual(await openBox(readBox(JSON.stringify(box))!, "seven quiet harbours"), seed);
  const old = await lockSeed(seed, "tenletters");
  assert.deepEqual(await openBox(readBox(JSON.stringify(old))!, "tenletters"), seed);
});
