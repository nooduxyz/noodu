import { test } from "node:test";
import assert from "node:assert/strict";

// A local endpoint keeps the client on this one URL (no public fallback), so the fake fetch below sees every call.
process.env.ROBINHOOD_RPC_URL = "http://127.0.0.1:1";

test("a rate limit inside a 200 answer is retried, not taken as a failed read (F-05)", async () => {
  const { isBusyBody, rpc } = await import("./feeds/rpc");
  assert.equal(isBusyBody({ jsonrpc: "2.0", error: { code: 429, message: "Too Many Requests" } }), true);
  assert.equal(isBusyBody({ jsonrpc: "2.0", error: { code: -32000, message: "execution reverted" } }), false);
  const real = globalThis.fetch;
  let n = 0;
  globalThis.fetch = (async () => {
    n++;
    const body = n < 3 ? { jsonrpc: "2.0", id: 1, error: { code: 429, message: "Too Many Requests" } } : { jsonrpc: "2.0", id: 1, result: "0x10" };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    assert.equal(await rpc<string>("eth_blockNumber", []), "0x10");
    assert.equal(n, 3);
  } finally {
    globalThis.fetch = real;
  }
});

/** Runs `job` with a fetch that always gives `answer`; returns how often each host was asked. */
async function asked(answer: () => Response, job: () => Promise<unknown>) {
  const real = globalThis.fetch;
  const wait = globalThis.setTimeout;
  const hosts: string[] = [];
  globalThis.fetch = (async (url: string) => (hosts.push(new URL(url).host), answer())) as typeof fetch;
  globalThis.setTimeout = ((f: () => void, ms?: number) => wait(f, (ms ?? 0) > 5_000 ? ms : 0)) as typeof setTimeout;
  try {
    await job().catch(() => undefined);
  } finally {
    globalThis.fetch = real;
    globalThis.setTimeout = wait;
  }
  return hosts;
}
const json = (error: unknown) => () => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error }), { status: 200 });

test("a revert is never taken for a busy endpoint, whatever its text says", async () => {
  const { isBusyBody, rpc } = await import("./feeds/rpc");
  for (const error of [
    { code: 3, message: "execution reverted: rate limit" },
    { code: 3, message: "Too Many Requests", data: "0x" },
    { code: -32000, message: "execution reverted: too many requests" },
    { code: -32000, message: "rate limit", data: "0x08c379a0" },
    { code: 429, message: "execution reverted: rate limit" },
  ]) assert.equal(isBusyBody({ error }), false, JSON.stringify(error));
  assert.equal(isBusyBody({ error: { code: -32005, message: "rate limit exceeded" } }), true);
  assert.equal((await asked(json({ code: 3, message: "execution reverted: rate limit", data: "0x" }), () => rpc("eth_call", []))).length, 1);
});

test("one relayed request has a ceiling of upstream attempts, and every endpoint still gets a turn", async () => {
  const { MAX_ATTEMPTS, rpc, rpcBatch } = await import("./feeds/rpc");
  process.env.ROBINHOOD_RPC_URL = "https://own.example";
  try {
    for (const job of [() => rpc("eth_blockNumber", []), () => rpcBatch([{ method: "eth_blockNumber", params: [] }])]) {
      const hosts = await asked(json({ code: 429, message: "Too Many Requests" }), job);
      assert.ok(hosts.length <= MAX_ATTEMPTS, `${hosts.length} attempts`);
      assert.equal(new Set(hosts).size, 4); // the own one, the official one and two other operators
    }
  } finally {
    process.env.ROBINHOOD_RPC_URL = "http://127.0.0.1:1";
  }
});
