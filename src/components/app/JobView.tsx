"use client";

import { useState } from "react";
import { explorerTx, shortAddress } from "@/config/brand";
import { POOL_TOKEN } from "@/config/contracts";
import { NeedWallet } from "@/components/app/parts";
import { download, useEngine } from "@/components/app/useEngine";
import { DownloadIcon } from "@/components/site/Icons";
import { showAmount } from "@/lib/amount";
import { closePart, isDead, jobDone, nameOf, removeJob, undecided, type Answer, type Job, type Part, type Stage } from "@/lib/engine";
import { plural } from "@/lib/format";
import type { Receipt } from "@/lib/receipt";

const STEPS = { sync: "Reading the pool", prove: "Making the proof in this browser", wallet: "Confirm in your wallet", mining: "Waiting for the chain" } as const;
const ORDER = ["sync", "prove", "wallet", "mining"] as const;

export function StageNote({ stage }: { stage: Stage | null }) {
  if (!stage) return null;
  const at = ORDER.indexOf(stage.step);
  const share = ((stage.part - 1 + (at + 0.5) / ORDER.length) / stage.parts) * 100;
  return (
    <div className="nd-note" role="status" data-testid="stage" data-step={stage.step}>
      <p>{STEPS[stage.step]}…{stage.parts > 1 ? ` Transaction ${stage.part} of ${stage.parts}.` : ""}{stage.merge ? " Joining small notes first." : ""}</p>
      <div className="nd-bar mt-2"><i style={{ width: `${share}%` }} /></div>
      {stage.tx ? <a className="nd-link mt-2 inline-block" href={explorerTx(stage.tx)} target="_blank" rel="noreferrer">View transaction</a> : null}
    </div>
  );
}

export const saveReceipt = (r: Receipt) => download(`noodu-receipt-${r.commitment.slice(2, 10)}.json`, r);

const TITLES = { send: "Private send", payout: "Payout", withdraw: "Withdrawal", exit: "Exit" } as const;
const total = (j: Job) => j.parts.reduce((s, p) => s + BigInt(p.amount), 0n);

/** A finished job: what was paid, with one receipt per line. */
export function JobRecord({ job }: { job: Job }) {
  const rows = job.parts.flatMap((p) => {
    const left = [...(p.done?.receipts ?? [])];
    return p.lines.map((l) => {
      if (p.closed) return { ...l, receipt: null, closed: true };
      const i = left.findIndex((r) => r.address === l.address && r.amount === l.amount && r.memo === l.memo);
      return { ...l, receipt: i >= 0 ? left.splice(i, 1)[0] : null, closed: false };
    });
  });
  const closed = job.parts.filter((p) => p.closed);
  return (
    <div className="nd-pad" data-testid="job-record">
      <h3>{TITLES[job.kind]}: {showAmount(total(job))} {POOL_TOKEN.symbol}</h3>
      <p className="mt-1 text-[14px] leading-5 text-[#565d5e]">
        {rows.length ? plural(rows.length, "person", "people") : ""}{job.parts.length > closed.length ? `${rows.length ? ", " : ""}${plural(job.parts.length - closed.length + job.merges, "transaction")}: ` : ""}
        {job.parts.map((p, i) => p.done ? <a key={p.done.tx} className="nd-link mr-2" href={explorerTx(p.done.tx)} target="_blank" rel="noreferrer">{shortAddress(p.done.tx)}{i < job.parts.length - 1 ? "," : ""}</a> : null)}
      </p>
      {closed.length ? <p className="nd-note warn mt-3" data-testid="closed">You chose not to pay {showAmount(closed.reduce((s, p) => s + BigInt(p.amount), 0n))} {POOL_TOKEN.symbol} of this again. Whether that part was paid is not known here.</p> : null}
      {job.to ? <p className="mt-2 text-[14px] leading-5">To <span className="nd-hash">{job.to}</span></p> : null}
      {rows.length ? (
        <ul className="nd-list nd-scroll mt-3" tabIndex={0} aria-label="Payments">
          {rows.map((r, i) => (
            <li key={i}>
              <span className="min-w-0"><span className="nd-hash">{shortAddress(r.address, 18, 8)}</span>{r.memo ? <small>{r.memo}</small> : null}{r.closed ? <small>Not paid again</small> : null}</span>
              <span className="text-right">{showAmount(r.amount)}
                {r.receipt ? <button type="button" className="nd-iconbtn ml-1 align-middle" aria-label={`Download the receipt of line ${i + 1}`} onClick={() => saveReceipt(r.receipt!)}><DownloadIcon size={14} /></button> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {rows.some((r) => r.receipt) ? <p className="mt-3 text-[13px] leading-[18px] text-[#565d5e]">A receipt shows one address and one amount to whoever holds the file. It also leads to this transaction, where everyone can see which wallet sent it. It cannot spend anything.</p> : null}
    </div>
  );
}

const WHAT = {
  void: "The list from the chain shows that another transaction used a private note this payment was going to spend. If that is right, this payment can no longer go through. It happens when the same key is used on another device. The list can also be wrong, and then the people below may already have been paid.",
  unclear: "The list from the chain shows a transaction that is only partly the same as this payment. It is not clear whether the people below were paid.",
  merge: "Before this payment, your own small notes had to be joined. The list from the chain shows another transaction with one of these notes, so that step can no longer go through as it was made. It paid nobody.",
  both: "This payment was made anew after an earlier transaction seemed to be dead. Now it looks as if the earlier one can still go through, and the new one may be out already. Only one of them should pay, so neither is sent from here. Check the chain again later.",
} as const;

/** A part of a payment that only the visitor can decide about. Nothing here is chosen beforehand, and only the two last buttons end it. */
function Decision({ job, part, run }: { job: Job; part: Part; run: (j: Job, again?: Answer) => Promise<unknown> }) {
  const [ticked, setTicked] = useState(false);
  const [problem, setProblem] = useState("");
  const ask = part.ask!;
  /** Checked again when the button is pressed. */
  const dead = isDead(ask.how, ask);
  const pending = part.pending!;
  const n = job.parts.indexOf(part) + 1;
  const links = [...ask.by.map((tx) => ({ tx, label: "Used the note" })), ...(pending.tx && !ask.by.includes(pending.tx) ? [{ tx: pending.tx, label: "Sent by you" }] : [])];
  return (
    <div className="nd-pad" data-testid="decision">
      <h2>{TITLES[job.kind]}: needs your decision</h2>
      {job.parts.length > 1 ? <p className="mt-1 text-[14px] leading-5 text-[#565d5e]">Part {n} of {job.parts.length}. Parts that are not done yet wait for your answer.</p> : null}
      <p className="mt-2 text-[15px] leading-[22px] text-[#565d5e]">{ask.how === "void" && pending.merge ? WHAT.merge : WHAT[ask.how]}</p>
      <ul className="nd-list mt-3" aria-label="Transactions">
        {links.map((l) => <li key={l.tx}><span>{l.label}</span><a className="nd-link" href={explorerTx(l.tx)} target="_blank" rel="noreferrer">{shortAddress(l.tx)}</a></li>)}
        <li><span>Contract</span><span className="text-right">{ask.contract === null ? "no independent answer" : ask.contract ? "says a note was used" : "says no note was used"}</span></li>
        <li><span>Second public RPC</span><span className="text-right">{ask.second === "same" ? "shows the same" : ask.second === "other" ? "shows something else" : ask.second === "unknown" ? "does not know this transaction" : "no answer"}</span></li>
      </ul>
      <h3 className="mt-4">At stake: {showAmount(part.amount)} {POOL_TOKEN.symbol}</h3>
      {job.to ? <p className="mt-2 text-[14px] leading-5">To <span className="nd-hash">{job.to}</span></p> : (
        <ul className="nd-list nd-scroll mt-2" tabIndex={0} aria-label="People in this part">
          {part.lines.map((l, i) => <li key={i}><span className="min-w-0"><span className="nd-hash">{shortAddress(l.address, 18, 8)}</span>{l.memo ? <small>{l.memo}</small> : null}</span><span>{showAmount(l.amount)}</span></li>)}
        </ul>
      )}
      <div className="nd-note warn mt-3">
        <p>Paying again may pay them twice, and a payment cannot be called back. {job.to ? "The explorer shows what this wallet received." : "The explorer does not show who a private payment went to, so ask the people."}</p>
        <label className="nd-check mt-2"><input type="checkbox" checked={ticked} onChange={(e) => setTicked(e.target.checked)} data-testid="decided" /><span>{job.to ? "I checked with the receiver or on the explorer" : `I asked the ${part.lines.length === 1 ? "person" : "people"}`}, and this part was not paid.</span></label>
      </div>
      <div className="mt-4 grid gap-2">
        <NeedWallet why="Connect the wallet that sends the transactions.">
          <button type="button" className="nd-btn-line w-full !bg-white" onClick={() => void run(job)}>Check the chain again</button>
          {dead ? null : <button type="button" className="nd-btn-line w-full !bg-white" onClick={() => void run(job, { of: nameOf(pending), how: "same" })} data-testid="same-again">Send the same transaction again</button>}
          <button type="button" className="nd-btn w-full" disabled={!ticked || !dead} aria-describedby={dead ? undefined : "why-not"} onClick={() => void run(job, { of: nameOf(pending), how: "new" })} data-testid="pay-again">Pay this part again</button>
          {dead ? null : <p id="why-not" className="text-[14px] leading-5 text-[#565d5e]" data-testid="why-not">{ask.how === "unclear" ? "Off, because it is not clear what happened to the first transaction." : ask.contract === false ? "Off, because the contract says that the first transaction can still go through." : "A second source has to confirm this first. Try again later."} The contract accepts the same transaction once.</p>}
        </NeedWallet>
        <button type="button" className="nd-btn-line w-full !bg-white" onClick={() => void closePart(job.id, nameOf(pending)).catch((e: Error) => setProblem(e.message))} data-testid="not-again">Do not pay again</button>
        {problem ? <p role="alert">{problem}</p> : null}
      </div>
    </div>
  );
}

/** Jobs that stopped half way. They come before any new payment, so nobody pays the same list twice by accident. */
export function Unfinished({ run, busy }: { run: (j: Job, isNew?: boolean, again?: Answer) => Promise<unknown>; busy: boolean }) {
  const snap = useEngine();
  const [sure, setSure] = useState("");
  const [problem, setProblem] = useState("");
  const open = snap.jobs.filter((j) => !jobDone(j));
  if (busy || !open.length) return null;
  return (
    <>
      {open.map((j) => {
        const ask = undecided(j);
        if (ask) return <Decision key={nameOf(ask.pending!)} job={j} part={ask} run={(job, again) => run(job, false, again)} />;
        const done = j.parts.filter((p) => p.done).length;
        const closed = j.parts.filter((p) => p.closed).length;
        const asked = j.parts.some((p) => p.pending);
        return (
          <div className="nd-pad" key={j.id} data-testid="unfinished">
            <h2>{TITLES[j.kind]} not finished</h2>
            <p className="mt-1 text-[15px] leading-[22px] text-[#565d5e]">{showAmount(total(j))} {POOL_TOKEN.symbol} in {plural(j.parts.length, "transaction")}, {done} done{closed ? `, ${closed} closed without paying again` : ""}. Continuing looks for the last one on chain first and can only offer that same one again. The contract accepts it once. Only one tab can do it at a time.</p>
            <div className="mt-4 grid gap-2">
              <NeedWallet why="Connect the wallet that sends the transactions."><button type="button" className="nd-btn w-full" onClick={() => void run(j)}>Continue</button></NeedWallet>
              {sure === j.id ? (
                <div className="nd-note warn">
                  <p>{asked ? "The last transaction may still land. If you make the same payment again, people could be paid twice. " : ""}Payments already made stay made; their receipts here are deleted.</p>
                  <button type="button" className="nd-btn-line mini mt-2 !bg-white" onClick={() => void removeJob(j.id).then(() => setProblem(""), (e: Error) => setProblem(e.message))}>Discard for good</button>
                  {problem ? <p className="mt-2" role="alert">{problem}</p> : null}
                </div>
              ) : <button type="button" className="nd-btn-line w-full !bg-white" onClick={() => setSure(j.id)}>Discard</button>}
            </div>
          </div>
        );
      })}
    </>
  );
}

/** True while something unfinished has to be settled first. */
export const useHasOpenJob = () => useEngine().jobs.some((j) => !jobDone(j));
