import assert from "node:assert/strict";
import { test } from "node:test";
import { encodeFunctionData } from "viem";
import { isNeutral } from "./neutral";
import { POOL_ABI, TOKEN_ABI } from "./pool";
import { MAX_CALLS, PERSONAL, checkBatch, runRelay } from "./relay";

const POOL = "0x" + "ab".repeat(20);
const WALLET = "0x" + "cd".repeat(20);
const word = `0x${"11".repeat(32)}` as const;
const one = (method: string, ...params: unknown[]) => checkBatch([{ method, params }], POOL);
const okay = (r: ReturnType<typeof checkBatch>) => "units" in r;
const view = (fn: string, args: unknown[] = []) => ({ to: POOL, data: encodeFunctionData({ abi: POOL_ABI, functionName: fn, args } as never) });
const token = (fn: string, args: unknown[]) => ({ to: "0x" + "ef".repeat(20), data: encodeFunctionData({ abi: TOKEN_ABI, functionName: fn, args } as never) });

test("reads that are the same for everybody pass", () => {
  for (const fn of ["root", "groupCount", "held", "token"]) assert.ok(okay(one("eth_call", view(fn), "latest")), fn);
  assert.ok(okay(one("eth_getBlockByNumber", "latest", false)));
  assert.ok(okay(one("eth_chainId")));
});

test("nothing that names a wallet, a note or a transaction gets through, alone or inside a batch", () => {
  const personal: [string, unknown[]][] = [
    ["eth_getBalance", [WALLET, "latest"]],
    ["eth_call", [token("balanceOf", [WALLET]), "latest"]],
    ["eth_call", [token("allowance", [WALLET, POOL]), "latest"]],
    ["eth_call", [{ from: WALLET, ...view("root") }, "latest"]],
    ["eth_call", [{ FROM: WALLET, ...view("root") }, "latest"]],
    ["eth_call", [view("spent", [word]), "latest"]],
    ["eth_call", [view("isRoot", [word]), "latest"]],
    ["eth_call", [{ ...view("root"), data: view("root").data + WALLET.slice(2).padStart(64, "0") }, "latest"]],
    ["eth_estimateGas", [{ from: WALLET, ...view("root") }, "latest"]],
    ["eth_getTransactionReceipt", [word]],
    ["eth_getTransactionByHash", [word]],
    ["eth_getTransactionCount", [WALLET, "latest"]],
    ["eth_getLogs", [{ address: POOL, fromBlock: "0x10", toBlock: "0x10" }]],
    ["eth_sendRawTransaction", ["0x00"]],
  ];
  for (const [method, params] of personal) {
    assert.equal(isNeutral({ method, params }, POOL), false, method);
    assert.deepEqual(one(method, ...params), { error: PERSONAL }, method);
    assert.ok("error" in checkBatch([{ method: "eth_chainId" }, { method, params }], POOL), `${method} in a batch`);
  }
});

test("other shapes are refused", () => {
  const no = [
    one("constructor"),
    one("eth_call", { to: WALLET, data: "0x" }),
    one("eth_call", view("root"), "latest", {}),
    one("eth_call", { ...view("root"), value: "0x1" }),
    one("eth_call", { ...view("root"), gas: "0xffffffff" }),
    one("eth_call", view("root"), WALLET),
    one("eth_chainId", 1),
    one("eth_getBlockByNumber", "latest", true),
    checkBatch([], POOL),
    checkBatch(Array(MAX_CALLS + 1).fill({ method: "eth_chainId" }), POOL),
  ];
  for (const r of no) assert.ok("error" in r);
  assert.equal(isNeutral({ method: "eth_call", params: [{ to: "", data: view("root").data }] }, ""), false);
});

test("a refused request is not charged and never reaches the chain; a charged one is asked once", async () => {
  let charged = 0;
  let asked = 0;
  const deps = { charge: async (n: number) => ((charged += n), null), one: async () => (asked++, { result: "0x1" }), many: async (c: unknown[]) => (asked++, c.map(() => "0x1")) };
  assert.equal((await runRelay({ method: "eth_getBalance", params: [WALLET, "latest"] }, deps, POOL)).status, 400);
  assert.deepEqual([charged, asked], [0, 0]);
  assert.equal((await runRelay({ method: "eth_chainId" }, deps, POOL)).status, 200);
  assert.deepEqual([charged, asked], [1, 1]);
  assert.equal((await runRelay({ method: "eth_chainId" }, { ...deps, charge: async () => "slow down" }, POOL)).status, 429);
  assert.equal(asked, 1);
});
