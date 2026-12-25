"use client";

import { decodeFunctionResult, encodeFunctionData } from "viem";
import { CHAIN } from "@/config/brand";
import { DEPLOY_BLOCK, POOL_ADDRESS, RULES, poolLive } from "@/config/contracts";
import { storageKey } from "@/config/storage";
import { anySpent, otherReceipt, poolLogs, precheck, rpcCall, waitForReceipt } from "@/lib/client";
import { DECIDE, LOCK_NAME, OTHER_TAB, alone, closePart as closeOne, evidenceOf, isDead, isOurs, jobDone, nameOf, readOutcome, runJob as runSteps, undecided, type Answer, type Job, type JobDeps, type Line, type Part, type Pending, type Stage } from "@/lib/jobs";
import { chunk, nextStep } from "@/lib/plan";
import { POOL_ABI, decodeTransaction, envelopeAt, type PoolEvent, type RawLog } from "@/lib/pool";
import { Memory, PoolLog, Reordered, compare, type ContractState } from "@/lib/reader";
import { makeReceipt, noteFromReceipt, type Receipt } from "@/lib/receipt";
import { openRecord, sealRecord } from "@/lib/vault";
import { proveInBrowser } from "@/lib/zk/browser";
import { hex32 } from "@/lib/zk/field";
import { nullifierOf } from "@/lib/zk/hash";
import { decodeAddress, encodeAddress, keysFrom, type Keys } from "@/lib/zk/keys";
import { open } from "@/lib/zk/note";
import { PAYEES_PER_TX, build, type Action, type Built, type OwnedNote } from "@/lib/zk/transaction";
import { GROUP, NoteTree } from "@/lib/zk/tree";

export { isDead, jobDone, nameOf, undecided, type Answer, type Job, type Line, type Part, type Pending, type Stage };

/*
 * Everything the app knows, kept in this tab's memory: the open key, the public list of pool transactions, the tree built from it, and
 * the notes that belong to the key. Finding your notes means trying every envelope here, so no server is asked which ones are yours.
 */
export type Seen = OwnedNote & { spent: boolean; tx: string; action: number };
/**
 * Where the list came from. "chain": a public RPC, compared with the contract and, for the first `alsoSite` transactions, with the
 * copy of this site. "site": this site's server, because the RPC gave no list; only number, root and money held are compared then.
 */
export type Source = { from: "chain" | "site"; alsoSite: number };
export type Snapshot = {
  open: boolean;
  address: string;
  /** "idle" before the first read. "partial": something is missing or does not fit, so the balance may be wrong and nothing can be sent. */
  sync: "idle" | "busy" | "ok" | "partial" | "error";
  error: string;
  source: Source | null;
  groups: number;
  scanned: number;
  balance: bigint;
  notes: Seen[];
  events: PoolEvent[];
  exits: PoolEvent[];
  jobs: Job[];
};

export type Sender = { address: string; send: (tx: { to: string; data: string }) => Promise<string> };

const EMPTY: Snapshot = { open: false, address: "", sync: "idle", error: "", source: null, groups: 0, scanned: 0, balance: 0n, notes: [], events: [], exits: [], jobs: [] };
type Taken = { amount: string; blinding: string; memo: string; commitment: string };
let snap = EMPTY;
const listeners = new Set<() => void>();
const set = (change: Partial<Snapshot>) => {
  snap = { ...snap, ...change };
  for (const f of listeners) f();
};
export const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));
export const getSnapshot = () => snap;
export const getServerSnapshot = () => EMPTY;

const newLog = () => new PoolLog(DEPLOY_BLOCK, RULES.maxGroups);
let seed: Uint8Array | null = null;
let keys: Keys | null = null;
const memory = new Memory(newLog, forget);
let source: Source | null = null;
let tree = new NoteTree();
let owned: (Omit<Seen, "spent"> & { fromReceipt?: true })[] = [];
let scanned = 0;
/** Notes the open key took from receipts, because their envelope on chain could not be opened. */
let taken: Taken[] = [];
/** Which transaction spent a note. */
const spentBy = new Map<string, PoolEvent>();
let exitsSeen = 0;

const where = () => ({ chainId: CHAIN.id, pool: POOL_ADDRESS as `0x${string}` });
export const currentKeys = () => keys;

// ---------------------------------------------------------------- key

export async function openKey(s: Uint8Array) {
  const mine = await keysFrom(s);
  seed = s;
  keys = mine;
  owned = [];
  scanned = 0;
  taken = [];
  const list = await storedTaken(takenKey(), s);
  const jobs = keys === mine ? await loadJobs() : [];
  if (keys !== mine) return; // closed or changed meanwhile
  taken = list ?? [];
  set({ open: true, address: mine.text, balance: 0n, notes: [], scanned: 0, jobs });
  void sync().catch(() => undefined);
}

export function closeKey() {
  seed?.fill(0);
  seed = null;
  keys = null;
  taken = [];
  owned = [];
  scanned = 0;
  set({ open: false, address: "", balance: 0n, notes: [], jobs: [], scanned: 0 });
}

// ---------------------------------------------------------------- reading the pool

/** Another list was taken, so everything worked out from the old one goes. */
function forget() {
  tree = new NoteTree();
  owned = [];
  scanned = 0;
  exitsSeen = 0;
  spentBy.clear();
}

/** Brings the tree and the spent marks up to date with the list. */
function index() {
  const mark = (e: PoolEvent) => e.nullifiers.forEach((n) => spentBy.set(n.toLowerCase(), e));
  while (tree.size < memory.log.events.length) {
    const e = memory.log.events[tree.size];
    tree.addGroup(e.commitments.map(BigInt));
    mark(e);
  }
  for (; exitsSeen < memory.log.exits.length; exitsSeen++) mark(memory.log.exits[exitsSeen]);
}

class Incomplete extends Error {}
const DIRECT = true;
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Requests for the list per press of a button. A pool that needs more goes on from there at the next one. */
const WORK = 240;

const newestBlock = async () => Number(BigInt(await rpcCall<string>("eth_blockNumber", [], DIRECT)));
/** Root, length and money held, from a public RPC and never through this site, all at one block. */
async function contractAt(block: number): Promise<ContractState> {
  const ask = async (fn: string) => {
    const raw = await rpcCall<`0x${string}`>("eth_call", [{ to: POOL_ADDRESS, data: encodeFunctionData({ abi: POOL_ABI, functionName: fn } as never) }, `0x${block.toString(16)}`], DIRECT);
    return decodeFunctionResult({ abi: POOL_ABI, functionName: fn, data: raw } as never) as unknown;
  };
  const [count, root, held] = await Promise.all(["groupCount", "root", "held"].map(ask));
  return { count: Number(count), root: root as string, held: held as bigint };
}

/** True when the list is all there. False when the RPC does not give the list. Throws Incomplete when something is wrong or missing. */
async function fromChain(): Promise<boolean> {
  let last = "";
  for (let k = 0; k < 4; k++) {
    if (k) await pause(1_200);
    const head = await newestBlock().catch(() => null);
    if (head === null) return false;
    const mine = memory.forChain();
    let whole: boolean;
    try {
      whole = await mine.read(poolLogs, head, WORK, () => set({ groups: mine.events.length }));
    } catch (e) {
      if (e instanceof Reordered) {
        memory.use(newLog(), false);
        continue;
      }
      return false;
    }
    memory.use(mine, false);
    index();
    const c = await contractAt(head);
    const how = compare(memory.log, hex32(tree.root), c);
    if (how === "same") return true;
    if (!whole) throw new Incomplete(`Read ${memory.log.events.length} of ${c.count} transactions so far. Press Refresh to go on from there.`);
    if (how === "short") {
      last = missing(c.count);
      memory.log.rewind();
    } else {
      last = "The list of transactions does not match the contract.";
      if (how === "different") memory.use(newLog(), false);
    }
  }
  memory.doubt(); // it did not fit four times, so the next reading starts from nothing
  throw new Incomplete(last);
}
const missing = (count: number) => `The contract has ${count} transactions, but only ${memory.log.events.length} could be read. A payment to you may be missing.`;

type Page = { deployed: boolean; pool: string; total: number; events: PoolEvent[]; exits: PoolEvent[]; behind: boolean; error?: string };
/** Second way: this site's copy. It can prove less, and the page says so. */
async function fromSite() {
  let last = "";
  for (let k = 0; k < 4; k++) {
    if (k) await pause(3_200); // the server looks at the chain every three seconds
    const log = memory.forSite();
    for (let tries = 0; ; ) {
      const res = await fetch(`/api/events?page=${Math.floor(log.events.length / 100)}`, { cache: "no-store" });
      const body = (await res.json().catch(() => null)) as Page | null;
      if (!res.ok || !body || body.error || !body.deployed || body.pool !== POOL_ADDRESS) throw new Error("The list of transactions could not be loaded.");
      const before = log.events.length;
      for (const e of body.events) if (e.group === log.events.length) log.add({ ...e, from: "site" });
      for (const e of body.exits) log.add({ ...e, from: "site" });
      set({ groups: log.events.length });
      if (log.events.length >= body.total && !body.behind) break;
      if (log.events.length === before) {
        if (++tries > 10) break;
        await pause(1_500);
      }
    }
    index();
    const c = await newestBlock().then(contractAt).catch(() => null);
    if (!c) throw new Incomplete("The contract could not be asked, so this list is not checked. Payments may be missing.");
    const how = compare(memory.log, hex32(tree.root), c);
    if (how === "same") return;
    last = how === "short" ? missing(c.count) : "The list from this site does not match the contract.";
    if (how === "different") memory.use(newLog(), true);
  }
  throw new Incomplete(last);
}

/** How many transactions this site's copy has exactly as we read them. 0 when it could not be asked. */
async function sameOnSite(): Promise<number> {
  if (!memory.log.events.length) return 0;
  const body = (await fetch(`/api/events?digest=${memory.log.events.length}`, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)) as { count?: number; digest?: string } | null;
  const n = body?.count ?? 0;
  if (!Number.isInteger(n) || n < 1 || n > memory.log.events.length) return 0;
  if (body?.digest !== memory.log.digest(n)) {
    memory.doubt();
    throw new Incomplete("The public RPC and this site show different lists of transactions. One of them is wrong, so a payment may be missing or changed.");
  }
  return n;
}

async function scan() {
  if (!keys) return;
  const mine = keys;
  const list = memory.log;
  while (scanned < list.events.length) {
    const until = Math.min(list.events.length, scanned + 8);
    const found = await Promise.all(
      list.events.slice(scanned, until).flatMap((e) =>
        e.commitments.map(async (c, i) => {
          const note = await open(mine, BigInt(c), envelopeAt(e.notes, i));
          return note && note.amount > 0n ? { ...note, commitment: BigInt(c), index: e.group * GROUP + i, tx: e.tx, action: e.action } : null;
        }),
      ),
    );
    if (keys !== mine || memory.log !== list) return;
    owned.push(...found.filter((n) => n !== null));
    scanned = until;
    set({ scanned });
  }
  adopt();
}

/**
 * Adds the notes from receipts wherever the chain has their commitment. Each place in the tree is a note of its own. Only where the
 * envelopes were already tried: a note found there later must not count twice.
 */
function adopt() {
  if (!keys) return;
  const have = new Set(owned.map((n) => n.index));
  for (const t of taken) {
    const commitment = BigInt(t.commitment);
    for (const e of memory.log.events.slice(0, scanned))
      e.commitments.forEach((c, i) => {
        const index = e.group * GROUP + i;
        if (BigInt(c) === commitment && !have.has(index)) owned.push({ amount: BigInt(t.amount), owner: keys!.address.owner, blinding: BigInt(t.blinding), memo: t.memo, commitment, index, tx: e.tx, action: e.action, fromReceipt: true });
      });
  }
}

function publish(change: Partial<Snapshot>) {
  const mine = keys;
  const notes: Seen[] = mine ? owned.map((n) => ({ ...n, spent: spentBy.has(hex32(nullifierOf(n.commitment, BigInt(n.index), mine.spendKey))) })) : [];
  set({ source, groups: memory.log.events.length, events: [...memory.log.events], exits: [...memory.log.exits], notes, balance: notes.reduce((s, n) => (n.spent ? s : s + n.amount), 0n), ...change });
}

let syncing: Promise<void> | null = null;
/** Brings the list, the tree and the balance up to date. Calls at the same time share one run. */
export function sync(): Promise<void> {
  if (!poolLive()) return Promise.resolve();
  syncing ??= (async () => {
    source = null; // what both sources agreed on counts for one reading only
    set({ sync: "busy" });
    try {
      if (await fromChain()) source = { from: "chain", alsoSite: await sameOnSite() };
      else {
        await fromSite();
        source = { from: "site", alsoSite: memory.log.events.length };
      }
      memory.complete();
      await scan();
      publish({ sync: "ok", error: "" });
    } catch (e) {
      const error = e instanceof Error ? e.message : "The chain could not be reached.";
      if (e instanceof Incomplete) {
        await scan();
        publish({ sync: "partial", error });
      } else set({ sync: "error", error });
      throw e;
    }
  })().finally(() => (syncing = null));
  return syncing;
}

const unspent = () => snap.notes.filter((n) => !n.spent);

// ---------------------------------------------------------------- records on this device

const JOBS = storageKey("job", "");
/** Names the owner's records without storing the address: the first bytes of the public owner number. */
const jobPrefix = () => storageKey("job", hex32(keys!.address.owner).slice(2, 18), "");
const NOTES = storageKey("note", "");
const takenKey = () => NOTES + hex32(keys!.address.owner).slice(2, 18);
const LOCK = storageKey(LOCK_NAME);
const locks = () => (typeof navigator === "undefined" ? undefined : navigator.locks);

async function loadJob(id: string): Promise<Job | null> {
  return seed && keys ? openRecord<Job>(seed, localStorage.getItem(jobPrefix() + id) ?? "") : null;
}
async function loadJobs(): Promise<Job[]> {
  if (!seed || !keys) return [];
  const out: Job[] = [];
  const names = Object.keys(localStorage).filter((k) => k.startsWith(jobPrefix()));
  for (const n of names) {
    const j = await openRecord<Job>(seed, localStorage.getItem(n) ?? "");
    if (j) out.push(j);
  }
  return out.sort((a, b) => b.at - a.at);
}
const showJobs = async () => {
  const mine = keys;
  const jobs = await loadJobs();
  if (keys === mine) set({ jobs });
};
// Another tab finished, continued or removed a payment.
if (typeof window !== "undefined")
  window.addEventListener("storage", (e) => {
    if (keys && (e.key === null || e.key.startsWith(jobPrefix()))) void showJobs();
    if (keys && (e.key === null || e.key === takenKey())) void reloadTaken();
  });

async function saveJob(job: Job) {
  if (!seed) throw new Error("The key is locked.");
  try {
    localStorage.setItem(jobPrefix() + job.id, await sealRecord(seed, job));
  } catch {
    throw new Error("This browser would not store the record of the payment, so nothing was sent. Free some space or leave private mode.");
  }
  await showJobs();
}

/** Refused while a payment runs in any tab, so a running one never loses its record. */
export async function removeJob(id: string) {
  await alone(locks(), LOCK, async () => {
    const job = await loadJob(id);
    if (job && undecided(job)) throw new Error(DECIDE);
    localStorage.removeItem(jobPrefix() + id);
  });
  await showJobs();
}

/** Every record of a payment made in this browser, of any key. */
export const countRecords = () => Object.keys(localStorage).filter((k) => k.startsWith(JOBS)).length;
/** Also removes the payments from receipts. The key file does not bring those back, so the page asks for them apart (countTaken). */
export async function removeAllRecords() {
  await alone(locks(), LOCK, async () => Object.keys(localStorage).filter((k) => k.startsWith(JOBS) || k.startsWith(NOTES)).forEach((k) => localStorage.removeItem(k)));
  if (keys) showTaken([]);
}

/** "locked": the key was closed or changed before this was done. */
export type Taking = "added" | "had" | "spent" | "not-yours" | "missing" | "locked";

/** The list stored for one key. Null when there is one that does not open: it must never be written over. */
async function storedTaken(name: string, s: Uint8Array): Promise<Taken[] | null> {
  const raw = localStorage.getItem(name);
  return raw === null ? [] : openRecord<Taken[]>(s, raw);
}
function showTaken(list: Taken[]) {
  taken = list;
  owned = owned.filter((n) => !n.fromReceipt);
  adopt();
  publish({});
}
/** Another tab added or removed payments from receipts. */
async function reloadTaken() {
  const [mine, own] = [keys, seed?.slice()];
  if (!mine || !own) return;
  const name = takenKey();
  for (let raw; ; ) {
    raw = localStorage.getItem(name);
    const list = await storedTaken(name, own);
    if (keys !== mine) return;
    if (localStorage.getItem(name) !== raw) continue; // changed while it was being opened
    if (list) showTaken(list);
    return;
  }
}

/** Waits a moment for the lock: another receipt takes milliseconds. A payment that is running takes longer, and then this says so. */
async function soon<T>(work: () => Promise<T>): Promise<T> {
  for (let k = 0; ; k++) {
    try {
      return await alone(locks(), LOCK, work);
    } catch (e) {
      if (k >= 20 || (e as Error).message !== OTHER_TAB) throw e;
      await pause(250);
    }
  }
}

/**
 * For a payment whose envelope this key cannot open: takes the note from its receipt. The key file and the chain cannot give such a note
 * back, so the stored list is read, merged and written under the lock that all tabs share, and never from this tab's memory.
 */
export async function takeReceipt(r: Receipt): Promise<Taking> {
  const mine = keys;
  if (!mine || !seed) return "locked";
  const own = seed.slice(); // closing the key wipes the original
  try {
    const n = noteFromReceipt(r, mine);
    if (!n) return "not-yours";
    const name = takenKey();
    await sync();
    if (keys !== mine) return "locked";
    const here = () => snap.notes.filter((x) => x.commitment === n.commitment);
    const told = (): Taking => (here().some((x) => !x.spent) ? "had" : "spent");
    if (here().length) return told();
    if (!snap.events.some((e) => e.commitments.some((c) => BigInt(c) === n.commitment))) return "missing";
    const next = await soon(async () => {
      const list = await storedTaken(name, own);
      if (!list) throw new Error("The payments from receipts in this browser could not be read, so nothing was changed. Keep this receipt.");
      if (list.some((t) => t.commitment === r.commitment)) return list;
      const all = [...list, { amount: r.amount, blinding: r.blinding, memo: r.memo, commitment: r.commitment }];
      const sealed = await sealRecord(own, all);
      try {
        localStorage.setItem(name, sealed);
      } catch {
        throw new Error("This browser would not store it. Free some space or leave private mode, and keep this receipt.");
      }
      return all;
    });
    if (keys !== mine) return "locked";
    await reloadTaken(); // another tab may have written again meanwhile
    if (keys !== mine) return "locked";
    return next.length && told() === "had" ? "added" : "spent";
  } finally {
    own.fill(0);
  }
}
/** The receipts of the open key's payments that only a receipt brings back. */
export const takenReceipts = () => taken.map((t) => makeReceipt({ pool: POOL_ADDRESS, address: snap.address, amount: BigInt(t.amount), memo: t.memo, blinding: BigInt(t.blinding), commitment: BigInt(t.commitment) }));
/** For how many keys this browser holds such payments. They are encrypted, so a closed key does not show how many payments. */
export const countTaken = () => Object.keys(localStorage).filter((k) => k.startsWith(NOTES)).length;

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");

export function newJob(kind: Job["kind"], lines: Line[], to?: string): Job {
  const parts = (kind === "payout" ? chunk(lines, PAYEES_PER_TX) : [lines]).map((l) => ({ lines: l, amount: l.reduce((s, x) => s + BigInt(x.amount), 0n).toString() }));
  return { id: newId(), at: Date.now(), kind, parts, merges: 0, ...(to ? { to } : {}) };
}
export const newWithdrawal = (amount: bigint, to: string): Job => ({ id: newId(), at: Date.now(), kind: "withdraw", to, parts: [{ lines: [], amount: amount.toString() }], merges: 0 });
/** Only for a pool that has used all its transactions: up to two whole notes per transaction, without change. */
export const newExit = (to: string): Job => ({ id: newId(), at: Date.now(), kind: "exit", to, parts: chunk(unspent(), 2).map((pair) => ({ lines: [], amount: pair.reduce((s, n) => s + n.amount, 0n).toString() })), merges: 0 });

// ---------------------------------------------------------------- transactions

const FUNCTION: Record<Action, string> = { deposit: "deposit", send: "send", payout: "payout", withdraw: "withdraw", exit: "exit" };

function calldata(b: Built, proof: `0x${string}`, amount: bigint, to?: string): `0x${string}` {
  const t = { root: b.root, nullifiers: b.nullifiers, commitments: b.commitments, notes: b.notes, proof };
  const args = b.action === "deposit" ? [t, amount] : b.action === "withdraw" || b.action === "exit" ? [t, amount, to] : [t];
  return encodeFunctionData({ abi: POOL_ABI, functionName: FUNCTION[b.action], args } as never);
}

/**
 * After a receipt: our event is in it, so it need not wait for the next read of the list. One RPC gave this receipt, so anything in it
 * that is not exactly what we made stays out of the list. False when ours is not there exactly once.
 */
async function settle(events: PoolEvent[], ours: (e: PoolEvent) => boolean): Promise<boolean> {
  const mine = events.filter(ours);
  if (mine.length !== 1) return false;
  if (memory.log.add(mine[0]) === "changed") memory.doubt();
  index();
  await scan();
  publish({});
  return true;
}
const eventsIn = (tx: string, r: { logs: RawLog[]; from: string }) => r.logs.filter((l) => l.address.toLowerCase() === POOL_ADDRESS).map((l) => decodeTransaction({ ...l, transactionHash: tx, from: r.from })).filter((e) => e !== null);

/** A deposit: the whole amount becomes one note of the open key. */
export async function deposit(amount: bigint, wallet: Sender, on: (s: Stage) => void): Promise<string> {
  if (!keys) throw new Error("Open your key first.");
  const show = (step: Stage["step"], tx?: string) => on({ step, part: 1, parts: 1, merge: false, ...(tx ? { tx } : {}) });
  show("sync");
  await sync();
  show("prove");
  const b = await build({ where: where(), action: "deposit", keys, tree, spend: [], pay: [], account: wallet.address as `0x${string}`, amount });
  const { proof } = await proveInBrowser(b);
  show("wallet");
  const tx = await wallet.send({ to: POOL_ADDRESS, data: calldata(b, proof, amount) });
  show("mining", tx);
  const r = await waitForReceipt(tx);
  if (!r.ok) throw new Error("The public RPC says that the transaction was refused. Press Refresh and look at your balance before you deposit again.");
  const made = { action: b.action, commitments: b.commitments, nullifiers: b.nullifiers, to: wallet.address };
  const ours = (e: PoolEvent) => isOurs(made, e) && e.amount === amount.toString();
  if (!(await settle(eventsIn(tx, r), ours))) {
    await sync();
    if (!memory.log.events.some(ours)) throw new Error("The public RPC does not show this deposit as you made it. Press Refresh and look at your balance before you deposit again.");
  }
  return tx;
}

/** Asks the contract. The RPC saw our transaction before the wallet did, so asking about its nullifiers tells nobody anything new. */
async function isSpent(n: string): Promise<boolean> {
  const data = encodeFunctionData({ abi: POOL_ABI, functionName: "spent", args: [n] } as never);
  return BigInt(await rpcCall<string>("eth_call", [{ to: POOL_ADDRESS, data }, "latest"], DIRECT)) === 1n;
}
const stored = { lockName: LOCK, load: loadJob, save: saveJob };

/** Starts a new payment or continues a stored one. `again` is the visitor's answer about a stopped transaction. The rules are in jobs.ts. */
export function runJob(job: Job, isNew: boolean, wallet: Sender, on: (s: Stage) => void, again?: Answer): Promise<Job> {
  const d: JobDeps = {
    ...stored,
    locks: locks(),
    all: loadJobs,
    sync,
    read: (p) => readOutcome(p, [...memory.log.events, ...memory.log.exits]),
    spent: isSpent,
    reread: () => memory.doubt(),
    evidence: (p, by) =>
      evidenceOf(p, by, { gone: () => anySpent(p.nullifiers, by.flatMap((e) => (e.from ? [e.from] : []))), receipt: async (tx, not) => otherReceipt(tx, not).then((r) => (typeof r === "string" ? r : eventsIn(tx, r))) }),
    prepare,
    send: async (p) => {
      await precheck(wallet.address, POOL_ADDRESS, p.data);
      return wallet.send({ to: POOL_ADDRESS, data: p.data });
    },
    mined: async (p, tx) => {
      const r = await waitForReceipt(tx);
      return r.ok && settle(eventsIn(tx, r), (e) => isOurs(p, e));
    },
    on,
  };
  return runSteps(job, isNew, d, again);
}

/** The visitor chose not to pay this part again. */
export async function closePart(id: string, of: string) {
  await closeOne(id, of, { ...stored, locks: locks() });
}

async function prepare(job: Job, part: Part, proving: (merge: boolean) => void): Promise<Pending> {
  if (!keys) throw new Error("Open your key first.");
  const me = keys;
  const amount = BigInt(part.amount);
  const notes = unspent();
  const exact = job.kind === "exit" ? notes.slice(0, 2) : null;
  const step = exact ? { kind: "final" as const, spend: exact } : nextStep(notes, amount);
  if (!step || (exact && exact.reduce((s, n) => s + n.amount, 0n) !== amount)) throw new Error("Your private balance does not cover this amount.");
  const merge = step.kind === "merge";
  proving(merge);
  const action: Action = merge ? "send" : job.kind;
  const isPublic = action === "withdraw" || action === "exit";
  const pay = merge || isPublic ? [] : part.lines.map((l) => ({ to: decodeAddress(l.address)!, amount: BigInt(l.amount), memo: l.memo }));
  const b = await build({ where: where(), action, keys: me, tree, spend: step.spend, pay, ...(isPublic ? { account: job.to as `0x${string}`, amount } : {}) });
  const { proof } = await proveInBrowser(b);
  const receipts = b.sealed.flatMap((s) => {
    // Matched by the numbers of the note, so a receipt always belongs to the line it is shown under.
    const line = pay.find((x) => x.to.owner === s.note.owner && x.amount === s.note.amount && (x.memo ?? "") === s.note.memo);
    return line ? [makeReceipt({ pool: POOL_ADDRESS, address: encodeAddress(line.to), amount: s.note.amount, memo: s.note.memo, blinding: s.note.blinding, commitment: s.commitment })] : [];
  });
  return { action, data: calldata(b, proof, amount, job.to), commitments: b.commitments, nullifiers: b.nullifiers.map((n) => n.toLowerCase()), receipts, merge, ...(isPublic ? { to: job.to } : {}) };
}

/** A receipt for a note you received, made from the note itself. */
export const receiptFor = (n: Seen) => makeReceipt({ pool: POOL_ADDRESS, address: snap.address, amount: n.amount, memo: n.memo, blinding: n.blinding, commitment: n.commitment });
export const poolIsFull = () => snap.groups >= RULES.maxGroups;
