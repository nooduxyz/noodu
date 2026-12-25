"use client";

import { useMemo, useState } from "react";
import { FileDrop } from "@/components/app/FileDrop";
import { KeyGate } from "@/components/app/KeyGate";
import { JobRecord, StageNote, Unfinished, useHasOpenJob } from "@/components/app/JobView";
import { SendButton } from "@/components/app/SendPanel";
import { save, useEngine, useJob } from "@/components/app/useEngine";
import { shortAddress } from "@/config/brand";
import { MAX_ROWS, RULES, POOL_TOKEN, poolLive } from "@/config/contracts";
import { parseAmount, showAmount } from "@/lib/amount";
import { MAX_CSV_BYTES, readCsv } from "@/lib/csv";
import { takeDraft } from "@/lib/draft";
import { newJob, poolIsFull, type Answer, type Job } from "@/lib/engine";
import { plural } from "@/lib/format";
import { paidBefore } from "@/lib/jobs";
import { chunk, countTransactions } from "@/lib/plan";
import { MEMO_BYTES } from "@/lib/zk/note";

export function PayoutPanel() {
  const snap = useEngine();
  const { run, stage, error, done, busy } = useJob();
  const pendingJob = useHasOpenJob();
  const [text, setText] = useState("");
  const [expected] = useState(() => parseAmount(takeDraft("/payout")));
  const [sure, setSure] = useState(false);
  const [again, setAgain] = useState(false);
  const file = useMemo(() => (text.trim() ? readCsv(text) : null), [text]);
  const good = file !== null && file.problems.length === 0 && file.rows.length > 0;
  const count = useMemo(() => (good ? countTransactions(snap.notes.filter((n) => !n.spent), chunk(file.rows, RULES.perPayout).map((c) => c.reduce((s, r) => s + r.amount, 0n))) : null), [good, file, snap.notes]);
  const parts = good ? Math.ceil(file.rows.length / RULES.perPayout) : 1;
  const short = good && snap.sync === "ok" && count === null;
  const lines = useMemo(() => (good ? file.rows.map((r) => ({ address: r.address, amount: r.amount.toString(), memo: r.memo })) : []), [good, file]);
  const before = useMemo(() => (lines.length ? paidBefore(snap.jobs, lines) : null), [snap.jobs, lines]);
  const change = (t: string) => {
    setText(t);
    setSure(false);
    setAgain(false);
  };
  // Whichever way a payout ends, a new or a continued one, no filled form and no active button stay behind.
  const finish = async (job: Job, isNew = false, again?: Answer) => {
    if (await run(job, isNew, again)) change("");
  };

  return (
    <KeyGate extra={<a href="#try" className="nd-btn-line mt-2 w-full !bg-white">Try it without a wallet</a>}>
      <StageNote stage={stage} />
      {error ? <p className="nd-note bad" role="alert" data-testid="error">{error}</p> : null}
      <Unfinished run={finish} busy={busy} />
      {done ? <JobRecord job={done} /> : null}
      {pendingJob || busy ? null : (
        <>
          <div className="nd-pad grid gap-3">
            <FileDrop label="Choose a CSV file" accept=".csv,text/csv,text/plain" max={MAX_CSV_BYTES} onText={change} note="Read in this browser. It is not uploaded." />
            <div>
              <label className="nd-lab" htmlFor="csv">Or paste the lines: address, amount, memo</label>
              <textarea id="csv" className="nd-input" spellCheck={false} autoComplete="off" placeholder={"address,amount,memo\nnoodu1…,1250.50,October"} value={text} onChange={(e) => change(e.target.value)} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] leading-[18px] text-[#565d5e]">
              <span>Up to {MAX_ROWS} rows. The memo is optional, up to {MEMO_BYTES} bytes.</span>
              <button type="button" className="nd-btn-line mini !bg-white" onClick={() => save("noodu-payout.csv", "address,amount,memo\n", "text/csv")}>Empty file</button>
            </div>
          </div>
          {file?.problems.length ? (
            <div className="nd-note bad" role="alert" data-testid="csv-problems">
              <p>{plural(file.problems.length, "problem")} in the file. Nothing is sent until all are fixed.</p>
              <ul className="nd-scroll mt-2 grid gap-1" tabIndex={0}>{file.problems.map((p, i) => <li key={i}>{p.line ? `Line ${p.line}: ` : ""}{p.text}</li>)}</ul>
            </div>
          ) : null}
          {good ? (
            <div className="nd-pad" data-testid="csv-preview">
              <h2>{plural(file.rows.length, "payment")}, {showAmount(file.total)} {POOL_TOKEN.symbol}</h2>
              <p className="mt-1 text-[14px] leading-5 text-[#565d5e]">{count === null ? "" : `${plural(count, "transaction")}, each confirmed in your wallet${count > parts ? ", including some that join small notes first" : ""}. `}Up to {RULES.perPayout} people fit in one transaction.</p>
              <ul className="nd-list nd-scroll mt-2" tabIndex={0} aria-label="Payments in the file">
                {file.rows.map((r) => <li key={r.line}><span className="min-w-0"><span className="nd-hash">{shortAddress(r.address, 18, 8)}</span>{r.memo ? <small>{r.memo}</small> : null}</span><span>{showAmount(r.amount)}</span></li>)}
              </ul>
              {file.repeated ? <p className="nd-note warn mt-3">{plural(file.repeated, "row pays", "rows pay")} an address that is already in the file. Each row is paid separately.</p> : null}
              {expected && expected !== file.total ? <p className="nd-note warn mt-3" data-testid="other-total">You typed {showAmount(expected)} on the home page. This file adds up to {showAmount(file.total)}.</p> : null}
              {short ? <p className="nd-note bad mt-3" role="alert">Your private balance of {showAmount(snap.balance)} does not cover this file.</p> : null}
              {file.unclear ? <p className="nd-note warn mt-3">“{file.unclear}” is read as {showAmount(parseAmount(file.unclear)!)}. A point always starts the decimals here. For a thousand, write it without a point.</p> : null}
              {before ? (
                <div className="nd-note bad mt-3" role="alert" data-testid="paid-before">
                  <p>{before.parts.every((p) => p.done) ? "You already paid exactly this list" : "You already started exactly this list"} on {new Date(before.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}. {before.parts.every((p) => p.done) ? "Paying it now pays everyone a second time." : "Paying it now pays some people a second time, and perhaps all of them."}</p>
                  <label className="nd-check mt-2"><input type="checkbox" checked={again} onChange={(e) => setAgain(e.target.checked)} data-testid="again" /><span>I want to pay all of them again.</span></label>
                </div>
              ) : null}
              <label className="nd-check mt-4"><input type="checkbox" data-testid="sure" checked={sure} onChange={(e) => setSure(e.target.checked)} /><span>I checked the list. A payment to a wrong address cannot be called back.</span></label>
            </div>
          ) : null}
          <p className="nd-note warn">{parts > 1 ? `Public for good: that your wallet made ${parts} payouts, each to at most ${RULES.perPayout} people, and when. Their number shows roughly how long your list is.` : `Public for good: that your wallet made a payout to at most ${RULES.perPayout} people, and when.`} The list itself is encrypted.</p>
          {poolIsFull() ? <p className="nd-note bad">The pool has used all its transactions. Only exits work now, on the withdraw page.</p> : null}
          <SendButton ready={poolLive() && good && sure && (!before || again) && count !== null && snap.sync === "ok" && !poolIsFull()} busy={busy} label={good ? `Pay ${plural(file.rows.length, "person", "people")}` : "Pay"} go={() => void finish(newJob("payout", lines), true)} />
        </>
      )}
    </KeyGate>
  );
}
