import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { CHAIN } from "@/config/brand";
import { anySpent, otherReceipt } from "@/lib/client";

const [ONE, TWO, THREE] = [CHAIN.rpc, ...CHAIN.fallbackRpcs];
const TX = `0x${"ab".repeat(32)}`;
const real = globalThis.fetch;
afterEach(() => void (globalThis.fetch = real));
/** Each endpoint answers with this body, or fails when it is an Error. */
function rpc(answers: Record<string, unknown>) {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => {
    asked.push(url);
    const a = answers[url];
    if (a instanceof Error || a === undefined) throw a ?? new Error("offline");
    return new Response(JSON.stringify(a));
  }) as typeof fetch;
  return asked;
}

test("a second RPC: no answer, does not know the transaction, and shows it are three things", async () => {
  const receipt = (status: string, transactionHash = TX) => ({ result: { status, transactionHash, logs: [] } });
  const ask = (a: unknown) => (rpc({ [TWO]: a }), otherReceipt(TX, ONE));
  assert.equal(await ask(new Error("offline")), "none");
  assert.equal(await ask({ error: { code: -32000, message: "busy" } }), "none");
  assert.equal(await ask({}), "none");
  assert.equal(await ask(receipt("0x1", `0x${"cd".repeat(32)}`)), "none", "an answer about something else is no answer");
  assert.equal(await ask({ result: null }), "unknown");
  assert.equal(await ask(receipt("0x0")), "unknown");
  assert.deepEqual(await ask(receipt("0x1")), { logs: [], from: TWO });
});

test("only an endpoint that did not supply the transaction can confirm that a note is spent", async () => {
  const word = (n: number) => ({ result: `0x${String(n).padStart(64, "0")}` });
  const notes = [`0x${"1".repeat(64)}`];
  const busy = { error: { code: -32000, message: "busy" } };
  const ask = (one: unknown, two: unknown, not: string[]) => (rpc({ [ONE]: one, [TWO]: two }), anySpent(notes, not));
  assert.equal(await ask(word(1), word(0), [ONE]), false, "the other one decides");
  assert.equal(await ask(word(0), word(1), [ONE]), true);
  for (const down of [busy, new Error("offline"), { result: "0x" }]) assert.equal(await ask(word(1), down, [ONE]), null, "the supplier confirms nothing");
  assert.equal(await ask(word(0), busy, [ONE]), false, "it can still say no");
  assert.equal(await ask(word(1), word(1), [ONE, TWO]), null, "both supplied something");
  for (const bad of [new Error("offline"), { error: { message: "x" } }, { result: "0x" }, { result: null }, word(2)]) assert.equal(await ask(bad, bad, []), null);
});

test("three operators: the third one can confirm when the second is down", async () => {
  assert.equal(new Set([ONE, TWO, THREE].map((u) => new URL(u).host.split(".").slice(-2).join("."))).size, 3);
  const spent = { result: `0x${"1".padStart(64, "0")}` };
  rpc({ [ONE]: spent, [THREE]: spent });
  assert.equal(await anySpent([`0x${"1".repeat(64)}`], [ONE]), true);
  rpc({ [ONE]: spent });
  assert.equal(await anySpent([`0x${"1".repeat(64)}`], [ONE]), null);
  rpc({ [THREE]: { result: { status: "0x1", transactionHash: TX, logs: [] } } });
  assert.deepEqual(await otherReceipt(TX, ONE), { logs: [], from: THREE });
});
