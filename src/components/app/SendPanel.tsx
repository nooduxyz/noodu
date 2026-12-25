"use client";

import { useState } from "react";
import { KeyGate } from "@/components/app/KeyGate";
import { JobRecord, StageNote, Unfinished, useHasOpenJob } from "@/components/app/JobView";
import { NeedWallet } from "@/components/app/parts";
import { useEngine, useJob } from "@/components/app/useEngine";
import { DotIcon } from "@/components/dots/Icon";
import { POOL_TOKEN, poolLive } from "@/config/contracts";
import { parseAmount, showAmount } from "@/lib/amount";
import { takeDraft } from "@/lib/draft";
import { newJob, poolIsFull, type Answer, type Job } from "@/lib/engine";
import { decodeAddress, encodeAddress } from "@/lib/zk/keys";
import { MEMO_BYTES, memoFits } from "@/lib/zk/note";

export function SendPanel() {
  const snap = useEngine();
  const { run, stage, error, done, busy } = useJob();
  const pendingJob = useHasOpenJob();
  const [text, setText] = useState(() => takeDraft("/send"));
  const [to, setTo] = useState("");
  const [memo, setMemo] = useState("");
  const amount = parseAmount(text);
  const target = decodeAddress(to);
  const finish = async (job: Job, isNew = false, again?: Answer) => {
    if (!(await run(job, isNew, again))) return;
    setText("");
    setTo("");
    setMemo("");
  };
  const wallet = /^0x[0-9a-fA-F]{40}$/.test(to.trim());
  const short = amount !== null && snap.sync === "ok" && amount > snap.balance;
  const ready = poolLive() && target !== null && amount !== null && amount > 0n && !short && memoFits(memo) && snap.sync === "ok" && !poolIsFull();

  return (
    <KeyGate>
      <StageNote stage={stage} />
      {error ? <p className="nd-note bad" role="alert" data-testid="error">{error}</p> : null}
      <Unfinished run={finish} busy={busy} />
      {done ? <JobRecord job={done} /> : null}
      {pendingJob && !busy ? null : (
        <>
          <div className="nd-fieldbox">
            <span className="nd-token"><DotIcon name="token" size={18} />{POOL_TOKEN.symbol}</span>
            <div className="min-w-0">
              <label htmlFor="amount">You send</label>
              <input id="amount" className="nd-big" inputMode="decimal" placeholder="0" autoComplete="off" maxLength={14} value={text} disabled={busy} onChange={(e) => setText(e.target.value.replace(/[^\d.]/g, ""))} />
              <small>{short ? `More than your private balance of ${showAmount(snap.balance)}.` : "Not published."}</small>
            </div>
          </div>
          <div className="nd-pad">
            <label className="nd-lab" htmlFor="to">NOODU address of the person</label>
            <textarea id="to" className="nd-input !min-h-[88px]" spellCheck={false} autoComplete="off" placeholder="noodu1…" value={to} disabled={busy} onChange={(e) => setTo(e.target.value.trim())} />
            {to && !target ? <p className="mt-2 text-[14px] text-err" role="alert">{wallet ? "This is a wallet address. Ask for the NOODU address, which starts with noodu1." : "This is not a NOODU address, or it has a typo."}</p> : null}
            <label className="nd-lab mt-3" htmlFor="memo">Memo for the receiver, optional, up to {MEMO_BYTES} bytes</label>
            <input id="memo" className="nd-input" autoComplete="off" value={memo} disabled={busy} onChange={(e) => setMemo(e.target.value)} />
            {memoFits(memo) ? null : <p className="mt-2 text-[14px] text-err" role="alert">The memo is too long, or it holds a line break or a hidden character.</p>}
          </div>
          <p className="nd-note warn">Public for good: that your wallet made a private send, and when. A payment to a wrong address cannot be called back.</p>
          {poolIsFull() ? <p className="nd-note bad">The pool has used all its transactions. Only exits work now, on the withdraw page.</p> : null}
          <SendButton ready={ready} busy={busy} label="Send privately" go={() => void finish(newJob("send", [{ address: encodeAddress(target!), amount: amount!.toString(), memo }]), true)} />
        </>
      )}
    </KeyGate>
  );
}

export function SendButton({ ready, busy, label, go }: { ready: boolean; busy: boolean; label: string; go: () => void }) {
  if (!poolLive()) return <button type="button" className="nd-btn" disabled>{label}</button>;
  return <NeedWallet why="A wallet sends the transaction and pays its gas. Everyone can see which wallet."><button type="button" className="nd-btn" disabled={!ready || busy} onClick={go} data-testid="go">{busy ? "Working…" : label}</button></NeedWallet>;
}
