"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Balance, Unlock } from "@/components/app/KeyGate";
import { JobRecord, StageNote, Unfinished, saveReceipt } from "@/components/app/JobView";
import { FileDrop } from "@/components/app/FileDrop";
import { download, useBox, useEngine, useJob, useReady } from "@/components/app/useEngine";
import { CopyButton } from "@/components/site/CopyButton";
import { explorerTx, shortAddress } from "@/config/brand";
import { poolLive } from "@/config/contracts";
import { showAmount } from "@/lib/amount";
import { closeKey, countRecords, countTaken, jobDone, openKey, receiptFor, removeAllRecords, removeJob, takenReceipts } from "@/lib/engine";
import { plural } from "@/lib/format";
import { ACTION_NAMES } from "@/lib/pool";
import { MIN_PASSWORD, createVault, openBox, readBox, weakPassword, type Box } from "@/lib/vault";

export function AccountPanel() {
  const snap = useEngine();
  const ready = useReady();
  const [box] = useBox();
  if (!ready) return <div className="nd-pad"><h2>Your key</h2><p className="mt-1 text-[15px]">This page needs JavaScript: the key is made in your browser.</p></div>;
  if (snap.open) return <Open />;
  if (box) return <><Unlock /><Forget /></>;
  return <Start />;
}

function Start() {
  const [mode, setMode] = useState<"make" | "load">("make");
  return (
    <>
      <div className="nd-tabs !max-w-none" role="tablist" aria-label="Make or load">
        <button type="button" aria-selected={mode === "make"} role="tab" onClick={() => setMode("make")}>Make a new key</button>
        <button type="button" aria-selected={mode === "load"} role="tab" onClick={() => setMode("load")}>Load a key file</button>
      </div>
      {mode === "make" ? <Make /> : <Load />}
    </>
  );
}

/** Password, download, and proof that the download opens. Only then is the key kept and its address shown. */
function Make() {
  const [, setBox] = useBox();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [made, setMade] = useState<Box | null>(null);
  const [saved, setSaved] = useState(false);
  const [check, setCheck] = useState("");
  const [file, setFile] = useState<Box | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const name = useRef("");

  if (!made)
    return (
      <form
        className="nd-pad"
        data-testid="make-key"
        onSubmit={async (e) => {
          e.preventDefault();
          const weak = weakPassword(password);
          if (weak) return setProblem(weak);
          if (password !== again) return setProblem("The two passwords are different.");
          setProblem("");
          setBusy(true);
          const v = await createVault(password);
          v.seed.fill(0);
          name.current = `noodu-key-${v.box.salt.slice(2, 8)}.json`;
          setMade(v.box);
          setPassword("");
          setAgain("");
          setBusy(false);
        }}
      >
        <h2>1. Choose a password</h2>
        <p className="mt-1 text-[15px] leading-[22px] text-[#565d5e]">It encrypts the key file. Nobody can reset it: without file and password the balance is lost for good.</p>
        <label className="nd-lab mt-4" htmlFor="new-password">Password, at least {MIN_PASSWORD} characters</label>
        <input id="new-password" className="nd-input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <label className="nd-lab mt-3" htmlFor="new-password-2">The same password again</label>
        <input id="new-password-2" className="nd-input" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        {problem ? <p className="nd-note bad mt-2" role="alert">{problem}</p> : null}
        <button type="submit" className="nd-btn mt-3 w-full" disabled={busy || !password || !again}>{busy ? "Making the key…" : "Make my key"}</button>
      </form>
    );

  return (
    <div className="nd-pad grid gap-3" data-testid="check-key">
      <div>
        <h2>2. Save the key file</h2>
        <p className="mt-1 text-[15px] leading-[22px] text-[#565d5e]">Keep it where you keep other keys, and keep a second copy. With its password it finds your payments on chain again. It does not hold payment records, and a payment you add from a receipt needs that receipt too.</p>
      </div>
      <button type="button" className={saved ? "nd-btn-line !bg-white" : "nd-btn"} onClick={() => { download(name.current, made); setSaved(true); }}>{saved ? "Download again" : "Download key file"}</button>
      {saved ? (
        <>
          <div className="mt-3">
            <h2>3. Prove that it opens</h2>
            <p className="mt-1 text-[15px] leading-[22px] text-[#565d5e]">Choose the file you just saved and type the password. Your address appears after that.</p>
          </div>
          <FileDrop label="Choose the saved key file" accept=".json,application/json" onText={(t) => { const b = readBox(t); setFile(b); setProblem(b ? "" : "This is not a NOODU key file."); }} chosen={file ? "Key file read." : ""} />
          <div>
            <label className="nd-lab" htmlFor="check-password">Password</label>
            <input id="check-password" className="nd-input" type="password" autoComplete="current-password" value={check} onChange={(e) => setCheck(e.target.value)} />
          </div>
          {problem ? <p className="nd-note bad" role="alert">{problem}</p> : null}
          <button
            type="button"
            className="nd-btn"
            disabled={!file || !check || busy}
            onClick={async () => {
              if (!file) return;
              if (file.data !== made.data || file.salt !== made.salt || file.iv !== made.iv) return setProblem("This is another key file, not the one you just saved.");
              setBusy(true);
              const seed = await openBox(file, check);
              setBusy(false);
              if (!seed) return setProblem("This password does not open the file.");
              setCheck("");
              setBox(file);
              await openKey(seed);
            }}
          >
            {busy ? "Opening…" : "Open the file and finish"}
          </button>
        </>
      ) : null}
    </div>
  );
}

function Load() {
  const [, setBox] = useBox();
  const [file, setFile] = useState<Box | null>(null);
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="nd-pad grid gap-3"
      data-testid="load-key"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!file) return;
        setBusy(true);
        const seed = await openBox(file, password);
        setBusy(false);
        if (!seed) return setProblem("This password does not open the file.");
        setBox(file);
        await openKey(seed);
      }}
    >
      <FileDrop label="Choose your key file" accept=".json,application/json" onText={(t) => { const b = readBox(t); setFile(b); setProblem(b ? "" : "This is not a NOODU key file."); }} chosen={file ? "Key file read." : ""} />
      <div>
        <label className="nd-lab" htmlFor="load-password">Password</label>
        <input id="load-password" className="nd-input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      {problem ? <p className="nd-note bad" role="alert">{problem}</p> : null}
      <button type="submit" className="nd-btn" disabled={!file || !password || busy}>{busy ? "Opening…" : "Open"}</button>
    </form>
  );
}

function Forget() {
  const [box, setBox] = useBox();
  const [sure, setSure] = useState(false);
  const [problem, setProblem] = useState("");
  const [agreed, setAgreed] = useState(false);
  const snap = useEngine();
  if (!box) return null;
  const remove = async () => {
    try {
      await removeAllRecords();
    } catch (e) {
      return setProblem((e as Error).message);
    }
    closeKey();
    setBox(null);
  };
  const records = sure ? countRecords() : 0;
  // Payments that only a receipt brings back. Those of a closed key are encrypted, so only their existence is known.
  const receipts = sure && snap.open ? takenReceipts() : [];
  const closed = sure ? countTaken() - (receipts.length ? 1 : 0) : 0;
  const stop = (receipts.length > 0 || closed > 0) && !agreed;
  if (!sure) return <button type="button" className="nd-btn-line" onClick={() => setSure(true)}>Remove the key from this browser</button>;
  return (
    <div className="nd-note warn">
      <p>Without the key file you saved, the balance cannot be reached again.{records ? ` This also deletes ${plural(records, "payment record")} with receipts from this browser. An unfinished payment cannot be continued after that, and nothing here will warn you if you pay the same people again.` : ""}</p>
      {receipts.length || closed ? (
        <div className="mt-3" data-testid="forget-taken">
          <p><b>{receipts.length ? `${plural(receipts.length, "payment")} here came from a receipt.` : "This browser holds payments that came from a receipt."}</b> The key file alone does not bring them back. Without their receipts that money is lost for good.</p>
          {receipts.length ? (
            <>
              <p className="mt-2">Save the receipts first:</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {receipts.map((r) => {
                  const spent = snap.notes.some((n) => n.spent && BigInt(r.commitment) === n.commitment);
                  return <button key={r.commitment} type="button" className="nd-btn-line mini !bg-white" onClick={() => saveReceipt(r)}>Receipt for {showAmount(BigInt(r.amount))}{spent ? ", already spent" : ""}</button>;
                })}
              </div>
            </>
          ) : null}
          {closed > 0 ? <p className="mt-2">{receipts.length ? "Another key has such payments here too. " : ""}Open that key first to save their receipts.</p> : null}
          <label className="nd-check mt-3"><input type="checkbox" data-testid="forget-agree" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /><span>I have saved these receipts, or I accept that this money is lost.</span></label>
        </div>
      ) : null}
      {problem ? <p className="mt-2" role="alert">{problem}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="nd-btn-line mini !bg-white" onClick={() => download(`noodu-key-${box.salt.slice(2, 8)}.json`, box)}>Download the file once more</button>
        <button type="button" className="nd-btn-line mini !bg-white" disabled={stop} data-testid="forget-go" onClick={() => void remove()}>Remove</button>
        <button type="button" className="nd-btn-line mini !bg-white" onClick={() => { setSure(false); setAgreed(false); }}>Keep it</button>
      </div>
    </div>
  );
}

function Open() {
  const snap = useEngine();
  const { run, stage, error, busy } = useJob();
  const done = snap.jobs.filter(jobDone);
  return (
    <>
      <div className="nd-pad" data-testid="address">
        <span className="nd-lab">Your NOODU address</span>
        <p className="nd-hash mt-2 !text-[14px] text-ink" data-testid="address-text">{snap.address}</p>
        <div className="mt-3"><CopyButton text={snap.address} label="Copy address" words /></div>
        <p className="mt-3 text-[13px] leading-[18px] text-[#565d5e]">Give it to people who pay you. It works on Robinhood Chain in this pool only and is not a wallet address. Two people who both know it can tell that it is the same person.</p>
      </div>
      {poolLive() ? (
        <>
          <Balance />
          <StageNote stage={stage} />
          {error ? <p className="nd-note bad" role="alert">{error}</p> : null}
          <Unfinished run={run} busy={busy} />
          <div className="nd-pad" data-testid="notes">
            <h2>Notes you own</h2>
            {snap.notes.length ? (
              <ul className="nd-list nd-scroll mt-2" tabIndex={0} aria-label="Notes">
                {[...snap.notes].reverse().map((n) => (
                  <li key={`${n.index}`}>
                    <span className="min-w-0">
                      {ACTION_NAMES[n.action]} {n.spent ? <span className="nd-tag grey ml-1">spent</span> : null}
                      <small>{n.memo ? `${n.memo} · ` : ""}<a className="nd-link" href={explorerTx(n.tx)} target="_blank" rel="noreferrer">{shortAddress(n.tx)}</a></small>
                    </span>
                    <span className="text-right">{showAmount(n.amount)}<small><button type="button" className="nd-link" onClick={() => saveReceipt(receiptFor(n))}>Receipt</button></small></span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-[15px] leading-[22px] text-[#565d5e]">{snap.sync === "partial" ? "None in the part that could be read." : snap.sync === "ok" ? <>None yet. <Link className="nd-link" href="/deposit">Deposit</Link>, or give your address to someone who pays you.</> : "Reading the pool…"}</p>
            )}
          </div>
          {done.map((j) => (
            <div key={j.id} className="nd-stack">
              <JobRecord job={j} />
              <button type="button" className="nd-btn-line mini justify-self-start" onClick={() => void removeJob(j.id).catch(() => undefined)}>Delete this record from the browser</button>
            </div>
          ))}
        </>
      ) : (
        <p className="nd-note">Your key is ready. There is no balance to show, because the contracts are not deployed yet.</p>
      )}
      <button type="button" className="nd-btn-line" onClick={closeKey}>Lock the key</button>
      <Forget />
    </>
  );
}
