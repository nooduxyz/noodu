import { decodeErrorResult, encodeAbiParameters, encodeFunctionData, keccak256, parseAbi, type Abi } from "viem";
import { CHAIN } from "@/config/brand";
import { PAYOUT_VERIFIER, POOL_ADDRESS, RULES } from "@/config/contracts";
import { showAmount } from "@/lib/amount";
import { ALL_ERRORS, ChainError, rpcCall } from "@/lib/client";
import type { Row } from "@/lib/csv";
import { POOL_ABI } from "@/lib/pool";
import { EXAMPLE_PREFIX, encodeAddress, keysFrom, newSeed, type Keys } from "@/lib/zk/keys";
import { open, type Note } from "@/lib/zk/note";
import { build, publicInputs, type Built } from "@/lib/zk/transaction";
import { NoteTree } from "@/lib/zk/tree";

/*
 * The simulation on /payout: the real file reader, the real notes, the real proof and the real contracts, with a balance that does not
 * exist. Nothing here imports the engine, the jobs or the wallet, so nothing here can send. The contracts are asked with eth_call, from
 * the browser at a public RPC and never through this site's relay.
 */

/** The largest deposit the pool takes. */
export const PLAY_BALANCE = RULES.maxDeposit;

export type Example = { csv: string; people: Keys[] };

/** Three people with throwaway keys, and a file that pays them. Their addresses carry a prefix that no paying form accepts. */
export async function makeExample(): Promise<Example> {
  const people = await Promise.all([0, 1, 2].map(async () => keysFrom(newSeed())));
  const lines = [["125.50", "December"], ["80", "December"], ["100", "Travel"]].map(([amount, memo], i) => `${encodeAddress(people[i].address, EXAMPLE_PREFIX)},${amount},${memo}`);
  return { csv: ["address,amount,memo", ...lines].join("\n"), people };
}

/** Why these rows cannot be one payout of the throwaway balance, or null. */
export function tooMuch(rows: readonly Row[], total: bigint): string | null {
  if (rows.length > RULES.perPayout) return `One payout holds at most ${RULES.perPayout} people. The simulation makes one.`;
  if (total > PLAY_BALANCE) return `The throwaway balance of ${showAmount(PLAY_BALANCE)} does not cover this file.`;
  return null;
}

/** A throwaway payer with one note in a tree of its own, and the payout of these rows from it, as the app would build it. */
export async function makePayout(rows: readonly Row[]): Promise<{ payer: Keys; built: Built }> {
  const where = { chainId: CHAIN.id, pool: POOL_ADDRESS as `0x${string}` };
  const payer = await keysFrom(newSeed());
  const tree = new NoteTree();
  const d = await build({ where, action: "deposit", keys: payer, tree, spend: [], pay: [], account: `0x${"22".repeat(20)}`, amount: PLAY_BALANCE });
  tree.addGroup(d.commitments.map(BigInt));
  const i = d.sealed.findIndex((s) => s.note.amount > 0n);
  const spend = [{ ...d.sealed[i].note, commitment: d.sealed[i].commitment, index: i }];
  return { payer, built: await build({ where, action: "payout", keys: payer, tree, spend, pay: rows.map((r) => ({ to: r.to, amount: r.amount, memo: r.memo })) }) };
}

/** The envelopes of a payout that this key opens. */
export async function opens(keys: Keys, b: Built): Promise<Note[]> {
  const found = await Promise.all(b.sealed.map((s) => open(keys, s.commitment, s.envelope)));
  return found.filter((n): n is Note => n !== null);
}

/** `none`: nobody gave a usable answer. That is neither a yes nor a no, and the page has to say so. */
export type Verdict = { is: "accepted" } | { is: "refused"; error: string } | { is: "none"; why: string };
type Ask = (params: unknown[]) => Promise<unknown>;
const chain: Ask = (params) => rpcCall("eth_call", params, true);

async function verdict(ask: Ask, params: unknown[], accepted: (answer: unknown) => boolean | null): Promise<Verdict> {
  try {
    const yes = accepted(await ask(params));
    return yes === null ? { is: "none", why: "The RPC gave an answer that makes no sense here." } : yes ? { is: "accepted" } : { is: "refused", error: "BadProof" };
  } catch (e) {
    if (e instanceof ChainError && e.data) {
      try {
        return { is: "refused", error: decodeErrorResult({ abi: ALL_ERRORS, data: e.data as `0x${string}` }).errorName };
      } catch {
        // not a refusal of these contracts
      }
    }
    return { is: "none", why: "No public RPC gave an answer." };
  }
}

const VERIFY = parseAbi(["function verify(bytes proof, bytes32[] publicInputs) view returns (bool)"]);

/** Asks the live payout verifier about a proof. Nothing is pretended in this question. */
export const askVerifier = (b: Built, proof: `0x${string}`, ask = chain): Promise<Verdict> =>
  verdict(ask, [{ to: PAYOUT_VERIFIER, data: encodeFunctionData({ abi: VERIFY, args: [proof, publicInputs(b)] }) }, "latest"], (r) => (r === `0x${"1".padStart(64, "0")}` ? true : r === `0x${"0".repeat(64)}` ? false : null));

/** Place of `isRoot[root]` in the storage of NooduPool: the mapping is in slot 6 (forge inspect storage-layout). */
const IS_ROOT_SLOT = 6n;
export const rootSlot = (root: `0x${string}`) => keccak256(encodeAbiParameters([{ type: "bytes32" }, { type: "uint256" }], [root, IS_ROOT_SLOT]));

const payoutCall = (b: Built, proof: `0x${string}`) => ({
  to: POOL_ADDRESS,
  data: encodeFunctionData({ abi: POOL_ABI as Abi, functionName: "payout", args: [{ root: b.root, nullifiers: b.nullifiers, commitments: b.commitments, notes: b.notes, proof }] }),
});

/**
 * Asks the live pool twice: as it is, and with one storage value set for this one question, "the tree with the throwaway note is known".
 * payout() returns nothing, so an address without code would look like a yes. The second answer therefore counts only when the first
 * one was the pool's own UnknownRoot.
 */
export async function askPool(b: Built, proof: `0x${string}`, ask = chain): Promise<{ now: Verdict; told: Verdict }> {
  const call = payoutCall(b, proof);
  const empty = (r: unknown) => (r === "0x" ? true : null);
  const now = await verdict(ask, [call, "latest"], empty);
  if (now.is !== "refused" || now.error !== "UnknownRoot") return { now, told: { is: "none", why: "Not asked, because the answer before it was not the expected one." } };
  return { now, told: await verdict(ask, [call, "latest", { [POOL_ADDRESS]: { stateDiff: { [rootSlot(b.root)]: `0x${"1".padStart(64, "0")}` } } }], empty) };
}
