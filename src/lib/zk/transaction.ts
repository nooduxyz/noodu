import { encodeAbiParameters, keccak256 } from "viem";
import { hex32, P, randomField } from "@/lib/zk/field";
import { commitmentOf, nullifierOf, ownerOf } from "@/lib/zk/hash";
import { newSeed, keysFrom, type Address, type Keys } from "@/lib/zk/keys";
import { seal, type Note, type Sealed } from "@/lib/zk/note";
import { DEPTH, type NoteTree } from "@/lib/zk/tree";

/** Same order as `enum Action` in NooduPool.sol. */
export const ACTIONS = { deposit: 0, send: 1, payout: 2, withdraw: 3, exit: 4 } as const;
export type Action = keyof typeof ACTIONS;
export type CircuitName = "transfer" | "payout";
export const circuitFor = (a: Action): CircuitName => (a === "payout" ? "payout" : "transfer");
export const OUTPUTS: Record<CircuitName, number> = { transfer: 2, payout: 16 };
/** People paid by one payout transaction. The sixteenth note is the change. */
export const PAYEES_PER_TX = OUTPUTS.payout - 1;

export type OwnedNote = Note & { commitment: bigint; index: number };
export type Payee = { to: Address; amount: bigint; memo?: string };

export type Built = {
  action: Action;
  circuit: CircuitName;
  /** Values for the circuit, keyed as in its ABI. They contain the spending key and never leave the browser. */
  witness: Record<string, unknown>;
  root: `0x${string}`;
  nullifiers: `0x${string}`[];
  commitments: `0x${string}`[];
  notes: `0x${string}`;
  sealed: Sealed[];
};

export type Where = { chainId: number; pool: `0x${string}` };

/** Same as NooduPool.contextOf: ties a proof to one chain, one pool, one action, one account, one amount and its envelopes. */
export function contextOf(where: Where, action: Action, account: `0x${string}`, amount: bigint, notes: `0x${string}`): bigint {
  const data = encodeAbiParameters(
    [{ type: "uint256" }, { type: "address" }, { type: "uint8" }, { type: "address" }, { type: "uint64" }, { type: "bytes32" }],
    [BigInt(where.chainId), where.pool, ACTIONS[action], account, amount, keccak256(notes)],
  );
  return BigInt(keccak256(data)) % P;
}

/** Crypto-grade shuffle, so the place of the change in the list says nothing. */
function shuffle<T>(list: T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const limit = 2 ** 32 - (2 ** 32 % (i + 1));
    let r: number;
    do r = crypto.getRandomValues(new Uint32Array(1))[0];
    while (r >= limit);
    const j = r % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

export async function build(o: {
  where: Where;
  action: Action;
  keys: Keys;
  tree: NoteTree;
  spend: OwnedNote[];
  pay: Payee[];
  /** Depositor for a deposit, receiver for a withdrawal; nothing for a private action. */
  account?: `0x${string}`;
  /** Public amount of a deposit or a withdrawal. */
  amount?: bigint;
}): Promise<Built> {
  const { action, keys, tree } = o;
  const circuit = circuitFor(action);
  const amount = o.amount ?? 0n;
  const isPublic = action === "deposit" || action === "withdraw" || action === "exit";
  if (isPublic !== amount > 0n) throw new Error("Wrong public amount.");
  if (o.spend.length > 2) throw new Error("One transaction spends at most two notes.");
  if (o.spend.length === 2 && o.spend[0].index === o.spend[1].index) throw new Error("The same note was picked twice.");
  const publicIn = action === "deposit" ? amount : 0n;
  const publicOut = action === "withdraw" || action === "exit" ? amount : 0n;
  const left = o.spend.reduce((s, n) => s + n.amount, publicIn) - o.pay.reduce((s, p) => s + p.amount, publicOut);
  if (left < 0n) throw new Error("The notes do not cover the amounts.");
  const size = OUTPUTS[circuit];
  if (o.pay.length > size - 1) throw new Error("Too many people for one transaction.");
  if (action === "exit" && left !== 0n) throw new Error("An exit has no change: withdraw exactly the notes you spend.");

  const outputs: Sealed[] = [];
  for (const p of o.pay) outputs.push(await seal(p.to, p.amount, p.memo));
  if (left > 0n || outputs.length < size) outputs.push(await seal(keys.address, left));
  // Padding notes are worth nothing and addressed to a key nobody keeps. From outside they look like any other.
  while (outputs.length < size) outputs.push(await seal((await keysFrom(newSeed())).address, 0n));
  const sealed = shuffle(outputs);

  const inputs = o.spend.map((n) => ({ amount: n.amount, spendKey: keys.spendKey, blinding: n.blinding, index: n.index, siblings: tree.siblings(n.index) }));
  while (inputs.length < 2) inputs.push({ amount: 0n, spendKey: randomField(), blinding: randomField(), index: 0, siblings: Array<bigint>(DEPTH).fill(0n) });

  const nullifiers = inputs.map((n) => nullifierOf(commitmentOf(n.amount, ownerOf(n.spendKey), n.blinding), BigInt(n.index), n.spendKey));
  const commitments = sealed.map((s) => s.commitment);
  const notes = `0x${sealed.map((s) => Array.from(s.envelope, (b) => b.toString(16).padStart(2, "0")).join("")).join("")}` as const;
  const root = tree.root;
  const context = contextOf(o.where, action, o.account ?? ZERO_ADDRESS, amount, notes);
  const s = (n: bigint) => hex32(n);
  return {
    action,
    circuit,
    witness: {
      root: s(root),
      public_in: s(publicIn),
      public_out: s(publicOut),
      context: s(context),
      nullifiers: nullifiers.map(s),
      commitments: commitments.map(s),
      inputs: inputs.map((n) => ({ amount: s(n.amount), spend_key: s(n.spendKey), blinding: s(n.blinding), index: s(BigInt(n.index)), siblings: n.siblings.map(s) })),
      outputs: sealed.map(({ note }) => ({ amount: s(note.amount), owner: s(note.owner), blinding: s(note.blinding) })),
    },
    root: s(root),
    nullifiers: nullifiers.map(s),
    commitments: commitments.map(s),
    notes,
    sealed,
  };
}

/** What the verifier reads next to the proof, in the order of `_prove` in NooduPool.sol. All of it is public. */
export function publicInputs(b: Built): `0x${string}`[] {
  const w = b.witness as { root: `0x${string}`; public_in: `0x${string}`; public_out: `0x${string}`; context: `0x${string}` };
  return [w.root, w.public_in, w.public_out, w.context, ...b.nullifiers, ...b.commitments];
}

/** The same proof with one digit changed, deep inside it. */
export function oneDigitChanged(proof: `0x${string}`): `0x${string}` {
  const at = 2 + 64 * 40 + 10;
  return `${proof.slice(0, at)}${proof[at] === "0" ? "1" : "0"}${proof.slice(at + 1)}` as `0x${string}`;
}
