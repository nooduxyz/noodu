import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeAbiParameters, encodeEventTopics } from "viem";
import { POOL_ADDRESS } from "@/config/contracts";
import { poolLogs } from "@/lib/client";
import { TooWide, saysTooWide } from "@/lib/feeds/rpc-errors";
import { rpc } from "@/lib/feeds/rpc";
import { POOL_ABI, type RawLog } from "@/lib/pool";
import { Memory, PoolLog, Reordered, compare } from "@/lib/reader";

const word = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as `0x${string}`;
const ZERO = `0x${"0".repeat(40)}` as `0x${string}`;
function raw(group: number, block: number, o: { action?: number; amount?: bigint; notes?: `0x${string}`; nullifier?: number } = {}): RawLog & { block: number } {
  const n = o.nullifier ?? group * 100 + 1;
  return {
    block,
    address: ZERO,
    topics: encodeEventTopics({ abi: POOL_ABI, eventName: "Transaction", args: { group: BigInt(group), action: o.action ?? 1, account: ZERO } } as never) as string[],
    data: encodeAbiParameters([{ type: "uint64" }, { type: "bytes32[2]" }, { type: "bytes32[]" }, { type: "bytes" }], [o.amount ?? 0n, [word(n), word(n + 1)], [word(n + 2), word(n + 3)], o.notes ?? "0xaabb"]),
    blockNumber: `0x${block.toString(16)}`,
    transactionHash: word(group + 1),
  };
}
/** An RPC that refuses a search which matches more than `limit` logs, as the official one does at 10,000. */
function chain(list: (RawLog & { block: number })[], limit: number) {
  const c = { asked: 0, refused: 0, list, get: async (from: number, to: number) => {
    c.asked++;
    const hit = c.list.filter((l) => l.block >= from && l.block <= to);
    if (hit.length > limit) {
      c.refused++;
      throw new TooWide();
    }
    return hit;
  } };
  return c;
}

test("a flooded pool is read whole although the RPC refuses large searches", async () => {
  // 25,000 transactions close together near the end of 24 days of blocks.
  const list = Array.from({ length: 25_000 }, (_, i) => raw(i, 7_000_000 + Math.floor(i / 8)));
  const c = chain(list, 10_000);
  const log = new PoolLog(0);
  assert.equal(await log.read(c.get, 8_900_000), true);
  assert.equal(log.events.length, 25_000);
  assert.ok(c.refused > 0 && c.asked < 60, `${c.asked} requests`);
});

test("the work is bounded, and the next call goes on where the last one stopped", async () => {
  const c = chain(Array.from({ length: 900 }, (_, i) => raw(i, 1_000 + i * 50)), 40);
  const log = new PoolLog(0);
  let rounds = 0;
  let last = -1;
  while (!(await log.read(c.get, 60_000, 10))) {
    rounds++;
    assert.ok(c.asked <= rounds * 10);
    assert.ok(log.events.length >= last);
    last = log.events.length;
    assert.ok(rounds < 40, "makes progress");
  }
  assert.ok(rounds > 1);
  assert.deepEqual(log.events.map((e) => e.group), Array.from({ length: 900 }, (_, i) => i));
});

test("an RPC that fails in between loses nothing", async () => {
  const c = chain(Array.from({ length: 100 }, (_, i) => raw(i, i * 1_000)), 1_000);
  const log = new PoolLog(0, 65_536, 10_000);
  let k = 0;
  const flaky = async (a: number, b: number) => {
    if (++k === 4) throw new Error("down");
    return c.get(a, b);
  };
  await assert.rejects(log.read(flaky, 99_000), /down/);
  assert.equal(log.events.length, 30);
  assert.equal(await log.read(flaky, 99_000), true);
  assert.equal(log.events.length, 100);
});

test("a node that lags one block behind is caught up with later", async () => {
  const all = [raw(0, 10), raw(1, 20), raw(2, 21), raw(3, 30)];
  const c = chain([all[0], all[1], all[3]], 100);
  const log = new PoolLog(0);
  await assert.rejects(log.read(c.get, 40), /left out/);
  c.list = all;
  assert.equal(await log.read(c.get, 40), true);
  assert.equal(log.events.length, 4);
  // The newest transaction was missing at the first visit; the overlap finds it.
  const late = new PoolLog(0);
  await late.read(chain(all.slice(0, 3), 100).get, 40);
  await late.read(c.get, 41);
  assert.equal(late.events.length, 4);
  // A chain that now says something else about a transaction already read is not mixed with the old story.
  c.list = [all[0], all[1], all[2], raw(3, 30, { notes: "0xffff" })];
  await assert.rejects(late.read(c.get, 42), Reordered);
});

test("compare: missing, invented, and changed public parts are found", () => {
  const make = (...l: RawLog[]) => {
    const log = new PoolLog(0);
    return log.read(async () => l, 5).then(() => log);
  };
  return make(raw(0, 1, { action: 0, amount: 100n }), raw(1, 2, { action: 3, amount: 30n })).then((log) => {
    const c = { count: 2, root: "0x01", held: 70n };
    assert.equal(compare(log, "0x01", c), "same");
    assert.equal(compare(log, "0x01", { ...c, count: 3 }), "short");
    assert.equal(compare(log, "0x01", { ...c, count: 1 }), "ahead");
    assert.equal(compare(log, "0x02", c), "different");
    assert.equal(compare(log, "0x01", { ...c, held: 60n }), "different"); // an exit is missing
  });
});

test("digest: one changed envelope, nullifier or amount gives another number", async () => {
  const read = async (...l: RawLog[]) => {
    const log = new PoolLog(0);
    await log.read(async () => l, 5);
    return log;
  };
  const a = await read(raw(0, 1), raw(1, 2));
  assert.equal(a.digest(), (await read(raw(0, 1), raw(1, 3))).digest(), "the block is not part of it");
  assert.equal(a.digest(1), (await read(raw(0, 1))).digest());
  assert.notEqual(a.digest(), (await read(raw(0, 1, { notes: "0xaabc" }), raw(1, 2))).digest());
  assert.notEqual(a.digest(), (await read(raw(0, 1, { nullifier: 7 }), raw(1, 2))).digest());
  assert.equal(a.digest(3), "0x");
});

test("which refusals mean: ask for less", () => {
  for (const yes of ["logs matched by query exceeds limit of 10000", "query returned more than 10000 results", "block range is too wide"]) assert.equal(saysTooWide(yes), true, yes);
  for (const no of ["ranges over 100 blocks are not supported on free plan", "Too Many Requests", "rate limit exceeded", "execution reverted", "header not found", undefined]) assert.equal(saysTooWide(no), false, String(no));
});

async function withFetch<T>(answer: (body: { params: { fromBlock: string; toBlock: string }[] }, url: string) => unknown, work: (hosts: string[]) => Promise<T>) {
  const old = globalThis.fetch;
  const hosts: string[] = [];
  globalThis.fetch = (async (url: string, init: { body: string }) => {
    hosts.push(String(url));
    return new Response(JSON.stringify(answer(JSON.parse(init.body), String(url))));
  }) as never;
  try {
    return await work(hosts);
  } finally {
    globalThis.fetch = old;
  }
}

test("browser and server both split when both RPCs refuse, and never ask this site for the chain's list", async () => {
  const list = Array.from({ length: 300 }, (_, i) => raw(i, i * 10));
  const answer = (b: { params: { fromBlock: string; toBlock: string }[] }, url: string) => {
    const [a, z] = [Number(b.params[0].fromBlock), Number(b.params[0].toBlock)];
    if (url.includes("drpc")) return { id: 1, error: { code: 35, message: "ranges over 100 blocks are not supported on free plan" } };
    const hit = list.filter((l) => l.block >= a && l.block <= z);
    return hit.length > 100 ? { id: 1, error: { code: -32000, message: "logs matched by query exceeds limit of 10000" } } : { id: 1, result: hit };
  };
  for (const get of [poolLogs, (a: number, b: number) => rpc<RawLog[]>("eth_getLogs", [{ address: POOL_ADDRESS, fromBlock: `0x${a.toString(16)}`, toBlock: `0x${b.toString(16)}` }])]) {
    await withFetch(answer, async (hosts) => {
      const log = new PoolLog(0);
      assert.equal(await log.read(get, 3_000), true);
      assert.equal(log.events.length, 300);
      assert.ok(hosts.every((h) => h.startsWith("https://")));
    });
  }
});

test("a contradicted list is never read on, from an RPC or from this site, until a new reading is complete", () => {
  let dropped = 0;
  const m = new Memory(() => new PoolLog(0), () => dropped++);
  const first = m.log;
  assert.equal(m.forChain(), first);
  m.complete();
  m.doubt();
  const site = m.forSite();
  assert.notEqual(site, first, "the RPC is gone now, so this site is asked, with an empty list");
  assert.equal(dropped, 1);
  assert.ok(m.doubted, "an empty list is not a complete reading");
  assert.equal(m.forSite(), site, "the new reading may take several steps");
  m.complete();
  assert.equal(m.doubted, false);

  m.doubt();
  m.complete();
  assert.ok(m.doubted, "the contradicted list itself cannot end the doubt");
  const next = m.forChain();
  assert.notEqual(next, site);
  m.use(next, false);
  assert.equal(m.forChain(), next);
  assert.ok(m.doubted);
  m.complete();
  assert.equal(m.doubted, false);
});
