import assert from "node:assert/strict";
import { test } from "node:test";
import { BOTH, CHANGED, DECIDE, GONE, NO_LOCKS, OTHER_OPEN, OTHER_TAB, UNCONFIRMED, WAIT, closePart, evidenceOf, isOurs, jobDone, nameOf, paidBefore, readOutcome, runJob, undecided, type Answer, type Evidence, type Job, type JobDeps, type Pending } from "@/lib/jobs";
import type { PoolEvent } from "@/lib/pool";

/** One browser: a storage and a lock shared by its tabs, and a chain that accepts each nullifier once. */
function browser() {
  const store = new Map<string, string>();
  const chain: PoolEvent[] = [];
  const paid: string[] = [];
  let held = false;
  let made = 0;
  let sent = 0;
  const locks = {
    request: async (_n: string, _o: unknown, f: (l: unknown) => Promise<unknown>) => {
      if (held) return f(null);
      held = true;
      try {
        return await f({});
      } finally {
        held = false;
      }
    },
  } as unknown as LockManager;
  const spentBy = (n: string) => chain.find((e) => e.nullifiers.includes(n));
  const land = (p: Pending, who: string[]) => {
    if (p.nullifiers.some(spentBy)) return false;
    chain.push({ group: chain.length, action: 2, account: "", amount: "0", nullifiers: p.nullifiers, commitments: p.commitments, notes: "", block: 1, tx: `tx${chain.length}` });
    paid.push(...who);
    return true;
  };
  const tab = (over: Partial<JobDeps> = {}): JobDeps => ({
    locks,
    lockName: "x",
    load: async (id) => (store.has(id) ? (JSON.parse(store.get(id)!) as Job) : null),
    all: async () => [...store.values()].map((x) => JSON.parse(x) as Job),
    save: async (j) => void store.set(j.id, JSON.stringify(j)),
    sync: async () => undefined,
    read: (p) => readOutcome(p, chain),
    spent: async (n) => Boolean(spentBy(n)),
    evidence: async (p) => ({ contract: p.nullifiers.some(spentBy), second: "same" }),
    reread: () => undefined,
    prepare: async (_j, part) => ({ action: "payout", data: `0x${part.lines.map((l) => l.address).join(",")}` as `0x${string}`, commitments: [`c${made}`, `d${made}`], nullifiers: [`n${made}`, `m${made++}`], receipts: [], merge: false }),
    send: async (p) => (land(p, p.data.slice(2).split(",")) ? `ok${sent++}` : `bad${sent++}`),
    mined: async (_p, tx) => tx.startsWith("ok"),
    on: () => undefined,
    ...over,
  });
  return { store, chain, paid, tab, land };
}
const line = (address: string, amount = "1", memo = "") => ({ address, amount, memo });
const job = (id = "a"): Job => ({ id, at: 1, kind: "payout", merges: 0, parts: [{ lines: [line("ann")], amount: "1" }, { lines: [line("bob")], amount: "1" }] });
const declined = () => Promise.reject(new Error("declined"));

test("two tabs with the same unfinished payout: everyone is paid once", async () => {
  const b = browser();
  await assert.rejects(runJob(job(), true, b.tab({ send: declined })), /declined/);
  const old = JSON.parse(b.store.get("a")!) as Job; // what the second tab still shows
  assert.ok(jobDone(await runJob(structuredClone(old), false, b.tab())));
  assert.deepEqual(b.paid, ["ann", "bob"]);
  assert.ok(jobDone(await runJob(structuredClone(old), false, b.tab())), "the second tab learns that it is finished");
  assert.deepEqual(b.paid, ["ann", "bob"]);
});

test("two tabs at the same time: one works, the other is told", async () => {
  const b = browser();
  await assert.rejects(runJob(job(), true, b.tab({ send: declined })));
  const old = JSON.parse(b.store.get("a")!) as Job;
  const both = await Promise.allSettled([runJob(old, false, b.tab()), runJob(old, false, b.tab())]);
  assert.deepEqual(both.map((r) => r.status), ["fulfilled", "rejected"]);
  assert.match(String((both[1] as PromiseRejectedResult).reason), new RegExp(OTHER_TAB));
  assert.deepEqual(b.paid, ["ann", "bob"]);
});

test("nothing runs without a lock, after removal, or beside another unfinished payment", async () => {
  const b = browser();
  await assert.rejects(runJob(job(), true, b.tab({ locks: undefined })), new RegExp(NO_LOCKS.slice(0, 40)));
  await assert.rejects(runJob(job(), true, b.tab({ send: declined })));
  await assert.rejects(runJob(job("b"), true, b.tab()), new RegExp(OTHER_OPEN));
  b.store.clear();
  await assert.rejects(runJob(job(), false, b.tab()), new RegExp(GONE));
  assert.deepEqual(b.paid, []);
});

test("after a refusal in the wallet the very same transaction is offered again", async () => {
  const b = browser();
  const seen: string[] = [];
  let leaked: Pending | null = null;
  await assert.rejects(runJob(job(), true, b.tab({ send: (p) => ((leaked = structuredClone(p)), seen.push(p.nullifiers[0]), declined()) })));
  // Whoever saw the declined transaction sends it. The next run finds it and does not pay again.
  b.land(leaked!, ["ann"]);
  const done = await runJob(JSON.parse(b.store.get("a")!) as Job, false, b.tab({ send: async (p) => (seen.push(p.nullifiers[0]), b.land(p, ["bob"]) ? "ok" : "bad") }));
  assert.ok(jobDone(done));
  assert.deepEqual([b.paid, seen], [["ann", "bob"], ["n0", "n1"]]);
});

test("a copy that lands first counts as our payment, not as a failure", async () => {
  const b = browser();
  const d = b.tab({ send: async (p) => (b.land(p, p.data.slice(2).split(",")), "bad") });
  assert.ok(jobDone(await runJob(job(), true, d)));
  assert.deepEqual(b.paid, ["ann", "bob"]);
});

test("a receiver cannot make a failed payout look finished with a copied commitment", async () => {
  const b = browser();
  let mine: Pending | null = null;
  await assert.rejects(runJob(job(), true, b.tab({ send: (p) => ((mine = structuredClone(p)), declined()) })));
  const p = mine as unknown as Pending;
  const fake: PoolEvent = { group: 0, action: 2, account: "", amount: "0", nullifiers: ["x1", "x2"], commitments: [p.commitments[0], "zz"], notes: "", block: 1, tx: "fake" };
  b.chain.push(fake);
  assert.equal(isOurs(p, fake), false);
  assert.equal(isOurs(p, { ...fake, commitments: p.commitments }), false, "all commitments copied, other notes spent");
  assert.equal(isOurs(p, { ...fake, nullifiers: p.nullifiers }), false);
  assert.equal(isOurs(p, { ...fake, nullifiers: p.nullifiers, commitments: p.commitments }), true);
  assert.equal(isOurs(p, { ...fake, nullifiers: p.nullifiers, commitments: p.commitments, action: 1 }), false);
  assert.ok(jobDone(await runJob(JSON.parse(b.store.get("a")!) as Job, false, b.tab())));
  assert.deepEqual(b.paid, ["ann", "bob"], "both were really paid");
});

test("the same list is recognised in any order; another amount or memo is another list", () => {
  const done = { ...job(), parts: job().parts.map((p) => ({ ...p, done: { tx: "t", receipts: [] } })) };
  assert.equal(paidBefore([done], [line("bob"), line("ANN")])?.id, "a");
  assert.equal(paidBefore([done], [line("ann"), line("bob", "2")]), null);
  assert.equal(paidBefore([done], [line("ann"), line("bob", "1", "May")]), null);
  assert.equal(paidBefore([job()], [line("ann"), line("bob")]), null, "nothing was paid yet");
  assert.equal(paidBefore([{ ...done, kind: "send" }], [line("ann"), line("bob")]), null);
});

const ev = (o: Partial<PoolEvent>): PoolEvent => ({ group: 0, action: 2, account: "", amount: "0", nullifiers: ["n0", "m0"], commitments: ["c0", "d0"], notes: "", block: 1, tx: "t", ...o });


/** A payout whose first transaction was stored, but the wallet said no. */
async function stopped() {
  const b = browser();
  let mine: Pending | null = null;
  await assert.rejects(runJob(job(), true, b.tab({ send: (p) => ((mine = structuredClone(p)), declined()) })));
  const p = mine as unknown as Pending;
  const now = () => JSON.parse(b.store.get("a")!) as Job;
  /** The same key on another device spends one of its notes. */
  const move = () => b.land({ ...p, nullifiers: [p.nullifiers[0], "zz"], commitments: ["q", "r"] }, []);
  const go = (of?: string, over: Partial<JobDeps> = {}, how: Answer["how"] = "new") => runJob(now(), false, b.tab(over), of === undefined ? undefined : { of, how });
  return { ...b, p, now, move, go };
}
const decide = new RegExp(DECIDE.slice(0, 40));
const changed = new RegExp(CHANGED.slice(0, 40));

const LIES: Record<string, (p: Pending) => PoolEvent[]> = {
  "other commitments": (p) => [ev({ nullifiers: p.nullifiers, commitments: ["q", "r"] })],
  "one other commitment": (p) => [ev({ nullifiers: p.nullifiers, commitments: [p.commitments[0], "r"] })],
  "one other nullifier": (p) => [ev({ nullifiers: [p.nullifiers[0], "zz"], commitments: p.commitments })],
  "another action": (p) => [ev({ nullifiers: p.nullifiers, commitments: p.commitments, action: 1 })],
  "somebody else's transaction": (p) => [ev({ nullifiers: [p.nullifiers[0], "zz"], commitments: ["q", "r"], tx: "forged" })],
  "a forged one beside the real one": (p) => [ev({ nullifiers: p.nullifiers, commitments: p.commitments }), ev({ group: 1, nullifiers: [p.nullifiers[0], "zz"], commitments: ["q", "r"] })],
  "an exit": (p) => [ev({ group: 65_536, action: 4, nullifiers: p.nullifiers, commitments: [] })],
};
for (const [name, lie] of Object.entries(LIES))
  test(`an RPC that shows our landed payout as ${name}: it asks, sends nothing, and keeps asking`, async () => {
    const s = await stopped();
    s.land(s.p, ["ann"]);
    const never = { read: (p: Pending) => readOutcome(p, lie(p)), prepare: () => assert.fail("made a new one"), send: () => assert.fail("sent"), evidence: async () => ({ contract: true, second: "same" as const }) };
    // Pressing Continue any number of times, in any tab, changes nothing.
    for (let k = 0; k < 3; k++) await assert.rejects(s.go(undefined, never), decide);
    assert.equal(undecided(s.now())?.pending?.nullifiers[0], s.p.nullifiers[0]);
    assert.deepEqual(s.paid, ["ann"]);
    // Neither does a list that hides it, although the same transaction could be offered then.
    await assert.rejects(s.go(undefined, { ...never, read: () => ({ how: "open" }) }), decide);
    // Once the RPC tells the truth, the payout is found and bob is paid.
    assert.ok(jobDone(await s.go()));
    assert.deepEqual(s.paid, ["ann", "bob"]);
  });

test("a note spent on another device: only the answer makes a new payment, and it pays once", async () => {
  const s = await stopped();
  s.move();
  await assert.rejects(s.go(), decide);
  assert.deepEqual(undecided(s.now())?.ask?.by, ["tx0"]);
  assert.deepEqual(s.paid, []);
  const answer = nameOf(s.p);
  // A refusal in the wallet after the answer: the new transaction is stored, and only that one is offered from now on.
  await assert.rejects(s.go(answer, { send: declined }), /declined/);
  assert.equal(undecided(s.now()), null);
  assert.equal(s.now().parts[0].earlier?.length, 1);
  await assert.rejects(s.go(answer), changed, "an answer counts once");
  assert.deepEqual(s.paid, []);
  const done = await s.go();
  assert.ok(jobDone(done));
  assert.deepEqual(s.paid, ["ann", "bob"]);
});

test("an answer sends nothing new when the old payment is there after all, or can still land", async () => {
  const a = await stopped();
  a.land(a.p, ["ann"]);
  await assert.rejects(a.go(undefined, { read: (p) => readOutcome(p, LIES["somebody else's transaction"](p)) }), decide);
  assert.ok(jobDone(await a.go(nameOf(a.p))));
  assert.deepEqual(a.paid, ["ann", "bob"], "the honest list shows that ann was paid");

  const b = await stopped();
  await assert.rejects(b.go(undefined, { read: (p) => readOutcome(p, LIES["somebody else's transaction"](p)) }), decide);
  const sent: string[] = [];
  await b.go(nameOf(b.p), { send: async (p) => (sent.push(p.nullifiers[0]), b.land(p, p.data.slice(2).split(",")) ? "ok" : "bad") });
  assert.equal(sent[0], b.p.nullifiers[0], "the very same transaction");
  assert.deepEqual(b.paid, ["ann", "bob"]);
});

const paysAnn = (p: Pending) => p.data.slice(2).split(",");
const waits = new RegExp(UNCONFIRMED.slice(0, 40));
const both = new RegExp(BOTH.slice(0, 40));
/** What the contract says, and what a second RPC shows for the transaction that spent the note. */
const says = (contract: (p: Pending) => boolean | null, second: Evidence["second"] = "same"): Partial<JobDeps> => ({ evidence: async (p) => ({ contract: contract(p), second }) });

for (const second of ["other", "unknown", "none"] as const)
  test(`the contract confirms, but the receipt from a second RPC is "${second}": nothing is made or sent`, async () => {
    const s = await stopped();
    s.move();
    const one = says(() => true, second);
    await assert.rejects(s.go(undefined, one), decide);
    const never = { ...one, prepare: () => assert.fail("made a new one"), send: () => assert.fail("sent") };
    for (let k = 0; k < 2; k++) await assert.rejects(s.go(nameOf(s.p), never), waits);
    const part = undecided(s.now())!;
    assert.deepEqual([nameOf(part.pending!), part.ask?.contract, part.ask?.second, part.earlier], [nameOf(s.p), true, second, undefined]);
    // The part waits. With both confirmations the same answer pays once.
    assert.ok(jobDone(await s.go(nameOf(s.p))));
    assert.deepEqual(s.paid, ["ann", "bob"]);
  });

for (const [name, contract] of [["says that its notes are unspent", false], ["cannot be asked", null]] as const)
  test(`the visitor confirms, but the contract ${name}: nothing is made, and the same transaction can be offered`, async () => {
    const s = await stopped();
    const lie = { read: (p: Pending) => readOutcome(p, LIES["somebody else's transaction"](p)), ...says(() => contract) };
    await assert.rejects(s.go(undefined, lie), decide);
    const never = { ...lie, prepare: () => assert.fail("made a new one"), send: () => assert.fail("sent") };
    for (let k = 0; k < 2; k++) await assert.rejects(s.go(nameOf(s.p), never), waits);
    const part = undecided(s.now())!;
    assert.equal(nameOf(part.pending!), nameOf(s.p), "the question stays, for the same transaction");
    assert.equal(part.ask?.contract, contract);
    assert.equal(part.earlier, undefined);
    // Offering the same one again needs no confirmation. A refusal leaves the question where it was.
    await assert.rejects(s.go(nameOf(s.p), { ...lie, prepare: never.prepare, send: declined }, "same"), /declined/);
    assert.ok(undecided(s.now()));
    const sent: string[] = [];
    await s.go(nameOf(s.p), { send: async (p) => (sent.push(nameOf(p)), s.land(p, paysAnn(p)) ? "ok" : "bad") }, "same");
    assert.equal(sent[0], nameOf(s.p));
    assert.deepEqual(s.paid, ["ann", "bob"]);
  });

test("an unclear list: the visitor's answer makes nothing new, also when the contract says that the notes are used", async () => {
  const s = await stopped();
  s.land(s.p, ["ann"]);
  const lie = { read: (p: Pending) => readOutcome(p, LIES["other commitments"](p)), prepare: () => assert.fail("made a new one"), send: () => assert.fail("sent") };
  await assert.rejects(s.go(undefined, lie), decide);
  await assert.rejects(s.go(nameOf(s.p), lie), waits);
  assert.deepEqual(s.paid, ["ann"]);
});

test("the contract is asked again after the proof: a replacement that is not safe any more is dropped", async () => {
  const s = await stopped();
  s.move();
  await assert.rejects(s.go(), decide);
  let asked = 0;
  let made = 0;
  const d = s.tab();
  await assert.rejects(s.go(nameOf(s.p), { ...says(() => asked++ === 0), prepare: (...a) => (made++, d.prepare(...a)), send: () => assert.fail("sent") }), waits);
  assert.deepEqual([asked, made], [2, 1]);
  assert.equal(nameOf(undecided(s.now())!.pending!), nameOf(s.p));
  assert.equal(s.now().parts[0].earlier, undefined);
});

/** A list and a contract that both lie once, so that a replacement is stored and offered while the first one is still open. */
async function replaced() {
  const s = await stopped();
  const lies = { read: (p: Pending) => readOutcome(p, nameOf(p) === nameOf(s.p) ? LIES["somebody else's transaction"](p) : []), ...says(() => true) };
  await assert.rejects(s.go(undefined, lies), decide);
  await assert.rejects(s.go(nameOf(s.p), { ...lies, send: declined }), /declined/);
  assert.notEqual(nameOf(s.now().parts[0].pending!), nameOf(s.p));
  return { ...s, lies };
}

test("after a reload an earlier transaction turns out to be open, and its replacement may be out: neither is sent", async () => {
  const s = await replaced();
  const never = { prepare: () => assert.fail("made a new one"), send: () => assert.fail("sent") };
  await assert.rejects(s.go(undefined, never), both);
  const name = nameOf(s.now().parts[0].pending!);
  assert.equal(undecided(s.now())?.ask?.how, "both");
  await assert.rejects(s.go(undefined, never), decide);
  for (const how of ["same", "new"] as const) await assert.rejects(s.go(name, never, how), both);
  await assert.rejects(s.go(name, { ...never, ...says(() => null) }, "same"), both);
  assert.deepEqual(s.paid, []);
  // Whichever of them lands is found, and the part is done.
  s.land(s.p, ["ann"]);
  assert.ok(jobDone(await s.go()));
  assert.deepEqual(s.paid, ["ann", "bob"]);
});

test("once the earlier transaction can no longer land, its stored replacement is offered and pays once", async () => {
  const s = await replaced();
  await assert.rejects(s.go(), both);
  s.move();
  await s.go(nameOf(s.now().parts[0].pending!), {}, "same");
  assert.deepEqual(s.paid, ["ann", "bob"]);
});

test("a join came first and the replaced payment is still open: no new payment is made, the first one is offered again", async () => {
  const s = await stopped();
  const lies = { read: (p: Pending) => readOutcome(p, nameOf(p) === nameOf(s.p) ? LIES["somebody else's transaction"](p) : s.chain) };
  await assert.rejects(s.go(undefined, lies), decide);
  const d = s.tab();
  let calls = 0;
  let joined = false;
  const sent: string[] = [];
  const prepare: JobDeps["prepare"] = async (j, part, f) => (++calls === 1 ? { ...(await d.prepare(j, part, f)), merge: true } : j.parts[0].done ? d.prepare(j, part, f) : assert.fail("made a second payment for ann"));
  await s.go(nameOf(s.p), {
    prepare,
    read: (p) => (joined ? readOutcome(p, s.chain) : lies.read(p)),
    ...says((p) => !joined || p.nullifiers.some((n) => s.chain.some((e) => e.nullifiers.includes(n)))),
    send: async (p) => (sent.push(nameOf(p)), s.land(p, p.merge ? [] : paysAnn(p)), (joined ||= p.merge), "ok"),
  });
  assert.equal(sent[1], nameOf(s.p), "the very first transaction again");
  assert.deepEqual(s.paid, ["ann", "bob"]);
});

test("a stored join after a replaced payment that is still open: the first payment is offered again", async () => {
  const s = await stopped();
  const lies = { read: (p: Pending) => readOutcome(p, nameOf(p) === nameOf(s.p) ? LIES["somebody else's transaction"](p) : []), ...says(() => true) };
  await assert.rejects(s.go(undefined, lies), decide);
  const d = s.tab();
  await assert.rejects(s.go(nameOf(s.p), { ...lies, send: declined, prepare: async (...a) => ({ ...(await d.prepare(...a)), merge: true }) }), /declined/);
  const sent: string[] = [];
  await s.go(undefined, { send: async (p) => (sent.push(nameOf(p)), s.land(p, paysAnn(p)) ? "ok" : "bad") });
  assert.equal(sent[0], nameOf(s.p));
  assert.deepEqual(s.paid, ["ann", "bob"]);
});

test("the replaced payment lands before the new one is sent: it counts, and nobody is paid again", async () => {
  const s = await replaced();
  s.land(s.p, ["ann"]);
  assert.ok(jobDone(await s.go()));
  assert.deepEqual(s.paid, ["ann", "bob"]);
});

test("an answer that cannot be carried out leaves the question where it was", async () => {
  const s = await stopped();
  s.move();
  await assert.rejects(s.go(), decide);
  await assert.rejects(s.go(nameOf(s.p), { prepare: async () => Promise.reject(new Error("no balance")) }), /no balance/);
  await assert.rejects(s.go(nameOf(s.p), { sync: async () => Promise.reject(new Error("offline")) }), /offline/);
  await assert.rejects(s.go("n99"), changed);
  assert.equal(nameOf(undecided(s.now())!.pending!), nameOf(s.p));
  assert.deepEqual(s.paid, []);
});

test("do not pay again: the part is closed without a transaction, the other part goes on", async () => {
  const s = await stopped();
  s.move();
  const d = s.tab();
  await assert.rejects(closePart("a", nameOf(s.p), d), changed, "there is no question yet");
  await assert.rejects(s.go(), decide);
  await assert.rejects(closePart("a", "n99", d), changed);
  await assert.rejects(closePart("a", nameOf(s.p), { ...d, locks: undefined }));
  await closePart("a", nameOf(s.p), d);
  assert.deepEqual(s.paid, []);
  await assert.rejects(s.go(nameOf(s.p)), changed, "an old tab cannot pay it any more");
  const done = await s.go();
  assert.ok(jobDone(done) && done.parts[0].closed && !done.parts[0].done);
  assert.deepEqual(s.paid, ["bob"]);
  assert.equal(paidBefore([done], [line("ann"), line("bob")])?.id, "a", "the same list still brings a warning");
});

test("a refused receipt or an unclear list right after sending makes no new payment", async () => {
  const b = browser();
  const send = async (p: Pending) => (b.land(p, p.data.slice(2).split(",")), "bad");
  await assert.rejects(runJob(job(), true, b.tab({ send, read: () => ({ how: "open" }) })), /stays unfinished/);
  const now = () => JSON.parse(b.store.get("a")!) as Job;
  await assert.rejects(runJob(now(), false, b.tab({ send, read: () => ({ how: "open" }) })), /stays unfinished/);
  let sent = false;
  await assert.rejects(runJob(now(), false, b.tab({ send: async (p) => ((sent = true), send(p)), read: (p) => (sent ? readOutcome(p, LIES["other commitments"](p)) : { how: "open" }) })), decide);
  assert.ok(undecided(now()));
  assert.deepEqual(b.paid, ["ann"]);
});

test("a payment counts as done only when the contract confirms its notes as used", async () => {
  const s = await stopped();
  await assert.rejects(s.go(undefined, { read: (p) => readOutcome(p, [ev({ nullifiers: p.nullifiers, commitments: p.commitments })]) }), new RegExp(WAIT.slice(0, 40)));
  assert.ok(s.now().parts[0].pending);
  const e = { action: "exit" as const, nullifiers: ["n0", "m0"], commitments: [], to: "0xAA" };
  const landed = ev({ group: 65_536, action: 4, commitments: [], account: "0xaa" });
  assert.deepEqual(readOutcome(e, [landed]), { how: "landed", tx: "t" });
  assert.equal(readOutcome(e, [{ ...landed, account: "0xbb" }]).how, "unclear");
});

test("the evidence beside the question names a second RPC only when it is another one", async () => {
  const p = { action: "payout" as const, nullifiers: ["n0", "m0"], commitments: ["c0", "d0"] };
  const e = ev({ nullifiers: ["n0", "zz"], commitments: ["q", "r"], from: "https://one" });
  const asked: string[] = [];
  const at = (by: PoolEvent, answer: PoolEvent[] | "unknown" | "none", gone: () => Promise<boolean | null> = async () => true) => evidenceOf(p, [by], { gone, receipt: async (_tx, not) => (asked.push(not), answer) });
  assert.deepEqual(await at(e, [{ ...e, from: "https://two" }]), { contract: true, second: "same" });
  assert.deepEqual(await at(e, [ev({})]), { contract: true, second: "other" });
  assert.deepEqual(await at(e, "unknown"), { contract: true, second: "unknown" });
  assert.deepEqual(await at(e, "none", async () => false), { contract: false, second: "none" });
  assert.deepEqual(asked, Array(4).fill("https://one"));
  assert.equal((await at({ ...e, from: "site" }, [e])).second, "none", "this site is not an independent source");
  assert.deepEqual(await at({ ...e, from: undefined }, [e], async () => Promise.reject(new Error("x"))), { contract: null, second: "none" });
  assert.equal(asked.length, 4);
  assert.equal((await evidenceOf(p, [], { gone: async () => true, receipt: async () => "none" })).second, "none", "no spending transaction, nothing confirmed");
});
