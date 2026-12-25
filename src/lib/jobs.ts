import type { PoolEvent } from "@/lib/pool";
import type { Receipt } from "@/lib/receipt";
import { ACTIONS, type Action } from "@/lib/zk/transaction";

/*
 * A payment that takes one or more transactions, and the only code that runs one. Rules that keep people from being paid twice:
 *   1. One payment runs at a time in this browser, over all tabs. The browser's own lock (Web Locks) decides. Without it nothing runs.
 *   2. The record in storage is the truth. It is read again under the lock before every transaction, never taken from a tab's memory.
 *   3. A transaction is stored before anybody else sees it. After that only the very same transaction is offered again. The contract
 *      accepts its notes once, whatever an RPC says.
 *   4. It counts as landed only when every nullifier and every commitment is the one we made.
 *   5. This code never replaces a transaction by itself. When the list says that it cannot land any more, or is not clear, the part is
 *      stored with a question (Ask) and stays so until the visitor answers it for exactly this transaction.
 *   6. The answer alone is not enough. A replacement is made, and sent, only while every earlier payment of the part is dead (isDead):
 *      the list shows that something else spent one of its notes, and a source that did not supply that says so too. Until then it waits.
 */
export type Line = { address: string; amount: string; memo: string };
export type Pending = { action: Action; data: `0x${string}`; commitments: string[]; nullifiers: string[]; receipts: Receipt[]; merge: boolean; to?: string; tx?: string };
/** What is known about the transactions that used our notes. It is shown to the visitor. Nothing is decided by it. */
export type Evidence = {
  /** Does the contract say that one of the notes was used? Only an RPC that did not supply the list can say yes. Null: no such answer. */
  contract: boolean | null;
  /** What an RPC that did not supply the transaction shows for it. "unknown": it answered and does not know it. "none": no answer. */
  second: "same" | "other" | "unknown" | "none";
};
/** "both": an earlier transaction can still land, and its replacement may be out already. */
export type Ask = Evidence & { how: "void" | "unclear" | "both"; at: number; by: string[] };
/** The visitor's answer for the transaction `of`: make a new payment, or offer the same one again. */
export type Answer = { of: string; how: "new" | "same" };
export type Part = {
  lines: Line[];
  amount: string;
  pending?: Pending;
  /** The visitor has to decide about `pending`. */
  ask?: Ask;
  /** Transactions the visitor allowed to replace. One of them may still turn out to have landed. */
  earlier?: Pending[];
  done?: { tx: string; receipts: Receipt[] };
  /** "Do not pay again": nothing more is sent for this part, and nobody knows for sure whether it was paid. */
  closed?: { at: number; by: string[]; tx?: string };
};
export type Job = { id: string; at: number; kind: "send" | "payout" | "withdraw" | "exit"; to?: string; parts: Part[]; merges: number };
/** What the page shows while a transaction is made. */
export type Stage = { step: "sync" | "prove" | "wallet" | "mining"; part: number; parts: number; merge: boolean; tx?: string };

const over = (p: Part) => Boolean(p.done || p.closed);
/** Nothing more will be sent for it. */
export const jobDone = (j: Job) => j.parts.every(over);
/** Names one transaction in an answer, so an answer never counts for another one. */
export const nameOf = (p: Pick<Pending, "nullifiers">) => p.nullifiers[0].toLowerCase();
export const undecided = (j: Job) => j.parts.find((p) => p.ask && p.pending && !over(p)) ?? null;

const low = (list: readonly string[]) => list.map((x) => x.toLowerCase());
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x.toLowerCase() === b[i].toLowerCase());
type Ours = Pick<Pending, "action" | "commitments" | "nullifiers" | "to">;
/** One equal commitment proves nothing: whoever has seen our transaction can put a copy of a commitment into their own. */
export const isOurs = (p: Ours, e: PoolEvent) =>
  e.action === ACTIONS[p.action] && same(p.nullifiers, e.nullifiers) && (p.action === "exit" || same(p.commitments, e.commitments)) && (!p.to || p.to.toLowerCase() === e.account.toLowerCase());

/**
 * What a list says about a transaction of ours. "open": none of its notes was spent, so it can still land. "void": other transactions
 * spent one of its notes, so it never can. "unclear": something looks partly like ours, or two transactions claim the same note, which
 * the contract does not allow. Copies of our commitments alone change nothing while our notes are unspent.
 */
type Doubt = { how: "void" | "unclear"; by: PoolEvent[] };
export type Reading = { how: "landed"; tx: string } | { how: "open" } | Doubt;
export function readOutcome(p: Ours, events: readonly PoolEvent[]): Reading {
  const mine = new Set(low(p.nullifiers));
  const notes = new Set(low(p.commitments));
  const spenders = events.filter((e) => e.nullifiers.some((n) => mine.has(n.toLowerCase())));
  if (!spenders.length) return { how: "open" };
  if (spenders.length === 1 && isOurs(p, spenders[0])) return { how: "landed", tx: spenders[0].tx };
  const claimed = spenders.flatMap((e) => low(e.nullifiers).filter((n) => mine.has(n)));
  const partly = events.some((e) => e.commitments.some((c) => notes.has(c.toLowerCase()))) || spenders.some((e) => low(e.nullifiers).every((n) => mine.has(n)));
  return { how: partly || new Set(claimed).size !== claimed.length ? "unclear" : "void", by: spenders };
}

const sameEvent = (a: PoolEvent, b: PoolEvent) => a.action === b.action && a.account.toLowerCase() === b.account.toLowerCase() && same(a.nullifiers, b.nullifiers) && same(a.commitments, b.commitments);
/** Collects what the visitor sees beside the question. `receipt` asks an RPC other than `not`. */
export async function evidenceOf(p: Ours, by: readonly PoolEvent[], d: { gone: (p: Ours, by: readonly PoolEvent[]) => Promise<boolean | null>; receipt: (tx: string, not: string) => Promise<PoolEvent[] | "unknown" | "none"> }): Promise<Evidence> {
  const contract = await d.gone(p, by).catch(() => null);
  // Without a recorded origin no RPC can be called a different one. This site's copy comes from public RPCs as well.
  const look = async (e: PoolEvent): Promise<Evidence["second"]> => {
    if (!e.from || e.from === "site") return "none";
    const r = await d.receipt(e.tx, e.from).catch(() => "none" as const);
    return typeof r === "string" ? r : r.some((x) => sameEvent(x, e)) ? "same" : "other";
  };
  const seen = await Promise.all(by.map(look));
  return { contract, second: seen.length ? ((["other", "unknown", "none"] as const).find((x) => seen.includes(x)) ?? "same") : "none" };
}
/** The one condition for a replacement: the transaction cannot land any more, and an RPC that did not supply the list confirms both halves. */
export const isDead = (how: string, e: Evidence) => how === "void" && e.contract === true && e.second === "same";

const lineKey = (l: Line) => JSON.stringify([l.address.toLowerCase(), l.amount, l.memo]);
/** The last payout from this browser with exactly the same payments, in any order. */
export function paidBefore(jobs: readonly Job[], lines: readonly Line[]): Job | null {
  const key = (list: readonly Line[]) => list.map(lineKey).sort().join("\n");
  const want = key(lines);
  return jobs.filter((j) => j.kind === "payout" && j.parts.some(over) && key(j.parts.flatMap((p) => p.lines)) === want).sort((a, b) => b.at - a.at)[0] ?? null;
}

export const WAIT = "Nothing was sent. The contract does not confirm yet what the list shows about this payment. Try again in a moment.";
export const DECIDE = "Stopped, and nothing more was sent. This payment needs your decision.";
export const UNCONFIRMED = "Nothing was sent, and no new payment was made. Two independent sources have to confirm that the first transaction can no longer go through, and they do not yet. You can send that same transaction again, or check the chain again later.";
export const BOTH = "Stopped, and nothing more was sent. An earlier transaction for this part can still go through, and the one that replaces it may be out already. Check the chain again later.";
export const CHANGED = "This payment has changed since you answered, so nothing was sent. Look at it again.";
export const LOCK_NAME = "payment";
export const NO_LOCKS = "This browser cannot tell whether the same payment already runs in another tab, so nothing is sent from it. Use a current version of Chrome, Edge, Firefox or Safari.";
export const OTHER_TAB = "A payment is already running in another tab. Finish it there first.";
export const GONE = "This payment was removed in another tab. Nothing more is sent for it.";
export const OTHER_OPEN = "Another payment is not finished yet. Continue or discard it first.";

type Locks = Pick<LockManager, "request">;
/** Runs `work` while no other tab does. Never waits: a second tab is told so. */
export async function alone<T>(locks: Locks | undefined, name: string, work: () => Promise<T>): Promise<T> {
  if (!locks) throw new Error(NO_LOCKS);
  return (await locks.request(name, { ifAvailable: true }, async (lock) => {
    if (!lock) throw new Error(OTHER_TAB);
    return work();
  })) as T;
}

export type JobDeps = {
  locks: Locks | undefined;
  lockName: string;
  load: (id: string) => Promise<Job | null>;
  all: () => Promise<Job[]>;
  save: (job: Job) => Promise<void>;
  /** Brings the list of pool transactions up to date. Throws when it is not complete. */
  sync: () => Promise<void>;
  read: (p: Pending) => Reading;
  spent: (nullifier: string) => Promise<boolean>;
  /** What sources other than the RPC that supplied `by` say about it. */
  evidence: (p: Pending, by: readonly PoolEvent[]) => Promise<Evidence>;
  /** The next look at the list reads everything again. */
  reread: () => void;
  prepare: (job: Job, part: Part, proving: (merge: boolean) => void) => Promise<Pending>;
  send: (p: Pending) => Promise<string>;
  /** Waits until it is mined. True when it did what it says. */
  mined: (p: Pending, tx: string) => Promise<boolean>;
  on: (s: Stage) => void;
};

/** `again` is the visitor's answer for one transaction. It is used up by the first look at the record. */
export function runJob(start: Job, isNew: boolean, d: JobDeps, again?: Answer): Promise<Job> {
  return alone(d.locks, d.lockName, async () => {
    let stored = !isNew;
    if (isNew && (await d.all()).some((j) => !jobDone(j))) throw new Error(OTHER_OPEN);
    let job = structuredClone(start);
    let answer = again;
    for (;;) {
      if (stored) {
        const now = await d.load(start.id);
        if (!now) throw new Error(GONE);
        job = now;
      }
      const i = job.parts.findIndex((p) => !over(p));
      const part = job.parts[i];
      const allowed = answer !== undefined && Boolean(part?.ask && part.pending && nameOf(part.pending) === answer.of);
      if (answer !== undefined && !allowed) throw new Error(CHANGED);
      const replace = answer?.how === "new";
      answer = undefined;
      if (!part) return job;
      const show = (step: Stage["step"], merge: boolean, tx?: string) => d.on({ step, part: i + 1, parts: job.parts.length, merge, ...(tx ? { tx } : {}) });
      const finish = async (p: Pending, tx: string) => {
        if (p.merge) job.merges++;
        else {
          part.done = { tx, receipts: p.receipts };
          delete part.earlier;
        }
        delete part.pending;
        delete part.ask;
        await d.save(job);
      };
      const landed = async (p: Pending) => {
        const r = d.read(p);
        if (r.how !== "landed") return false;
        // Asked again, because a payment that only seems to be done would never be paid.
        if (!(await Promise.all(p.nullifiers.map(d.spent))).every(Boolean)) throw new Error(WAIT);
        await finish(p, r.tx);
        return true;
      };
      /** What happens when a transaction of ours can no longer be offered as it is. Nothing here makes another one. */
      const stop = async (p: Pending, r: Doubt): Promise<never> => {
        part.ask = { how: r.how, at: Date.now(), by: [...new Set(r.by.map((e) => e.tx))], ...(await d.evidence(p, r.by)) };
        d.reread();
        await d.save(job);
        throw new Error(DECIDE);
      };
      /** The first of these that is not proven unable to land. */
      const standing = async (list: Pending[]) => {
        for (const e of list) {
          const r = d.read(e);
          const says = await d.evidence(e, "by" in r ? r.by : []);
          if (!isDead(r.how, says)) return { p: e, says };
        }
        return null;
      };

      show("sync", Boolean(part.pending?.merge));
      await d.sync();
      const old = part.pending;
      if (old && (await landed(old))) continue;
      // A transaction the visitor gave up may have landed after all. Then this part is paid.
      let paid = false;
      for (const e of part.earlier ?? []) if (!e.merge && !paid) paid = await landed(e);
      if (paid) continue;

      const r = old && d.read(old);
      if (old && r && "by" in r && !allowed) await stop(old, r);
      if (part.ask && !allowed) throw new Error(DECIDE);
      const anew = !old || (replace && "by" in r!);
      // Joins pay only the owner. The one that is replaced now is looked at all the same.
      const before = [...(old && anew ? [old] : []), ...(part.earlier ?? []).filter((x) => !x.merge)];
      let bad = await standing(before);
      let next: Pending | undefined;
      if (anew && !bad) {
        next = await d.prepare(job, part, (merge) => show("prove", merge));
        bad = await standing(before); // making it took a while, and it has not been stored or shown to anybody yet
      }
      if (bad) {
        const ask = { at: Date.now(), by: [], ...bad.says };
        if (old && !anew && !old.merge) {
          // `old` replaces an earlier one that is not proven dead, and somebody may have seen it already. So neither is offered.
          part.ask = { ...ask, how: "both" };
          await d.save(job);
          throw new Error(BOTH);
        }
        if (bad.p === old) {
          part.ask = { ...part.ask!, ...bad.says };
          await d.save(job);
          d.reread();
          throw new Error(UNCONFIRMED);
        }
        // No other payment is out (a join pays only the owner): what was made is dropped, and the earlier one takes its place again.
        part.earlier = [...(part.earlier ?? []).filter((x) => x !== bad.p), ...(old ? [old] : [])];
        part.pending = bad.p;
        delete part.ask;
        if (bad.says.contract !== false) part.ask = { ...ask, how: "unclear" };
        await d.save(job);
        if (part.ask) throw new Error(DECIDE);
        continue;
      }
      if (next) {
        if (old) part.earlier = [...(part.earlier ?? []), old];
        part.pending = next;
      }
      // "The same one again" leaves the question in place until the transaction has landed.
      if (!allowed || replace) delete part.ask;
      await d.save(job);
      stored = true;

      const p = part.pending!;
      show("wallet", p.merge);
      const tx = await d.send(p);
      p.tx = tx;
      await d.save(job);
      show("mining", p.merge, tx);
      if (await d.mined(p, tx)) {
        await finish(p, tx);
        continue;
      }
      // The receipt does not show it, or not as we made it. Somebody may have sent a copy of it first, which pays the same people.
      await d.sync();
      if (await landed(p)) continue;
      const after = d.read(p);
      if ("by" in after) await stop(p, after);
      throw new Error("The public RPC does not show this payment as done. It stays unfinished. Press Continue, and it is checked again before anything is sent.");
    }
  });
}

/** "Do not pay again": closes the part whose transaction is named. Sends nothing and asks nobody. */
export function closePart(id: string, of: string, d: Pick<JobDeps, "locks" | "lockName" | "load" | "save">): Promise<Job> {
  return alone(d.locks, d.lockName, async () => {
    const job = await d.load(id);
    if (!job) throw new Error(GONE);
    const part = undecided(job);
    if (!part || nameOf(part.pending!) !== of) throw new Error(CHANGED);
    part.closed = { at: Date.now(), by: part.ask!.by, ...(part.pending!.tx ? { tx: part.pending!.tx } : {}) };
    delete part.pending;
    delete part.ask;
    delete part.earlier;
    await d.save(job);
    return job;
  });
}
