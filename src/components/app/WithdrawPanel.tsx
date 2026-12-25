"use client";

import { useState } from "react";
import { isAddress as checksummed } from "viem";
import { KeyGate } from "@/components/app/KeyGate";
import { JobRecord, StageNote, Unfinished, useHasOpenJob } from "@/components/app/JobView";
import { SendButton } from "@/components/app/SendPanel";
import { useEngine, useJob } from "@/components/app/useEngine";
import { DotIcon } from "@/components/dots/Icon";
import { useWallet } from "@/components/wallet/WalletProvider";
import { shortAddress } from "@/config/brand";
import { PAYOUT_VERIFIER, POOL_ADDRESS, SMALL_CROWD, POOL_TOKEN, TOKEN_ADDRESS, TRANSFER_VERIFIER, poolLive } from "@/config/contracts";
import { parseAmount, showAmount } from "@/lib/amount";
import { takeDraft } from "@/lib/draft";
import { newExit, newWithdrawal, poolIsFull, type Answer, type Job } from "@/lib/engine";
import { plural } from "@/lib/format";

/** Contracts of the app itself. They would keep the money for good. */
const CONTRACTS: string[] = [POOL_ADDRESS, TOKEN_ADDRESS, TRANSFER_VERIFIER, PAYOUT_VERIFIER];

export function WithdrawPanel() {
  const snap = useEngine();
  const { address } = useWallet();
  const { run, stage, error, done, busy } = useJob();
  const pendingJob = useHasOpenJob();
  const [text, setText] = useState(() => takeDraft("/withdraw"));
  const [to, setTo] = useState("");
  const full = poolIsFull();
  const amount = full ? snap.balance : parseAmount(text);
  const target = /^0x[0-9a-fA-F]{40}$/.test(to) && (to === to.toLowerCase() || checksummed(to)) && !CONTRACTS.includes(to.toLowerCase()) && !/^0x0{40}$/.test(to) ? to.toLowerCase() : null;
  const other = address !== null && target !== null && address.toLowerCase() !== target;
  const finish = async (job: Job, isNew = false, again?: Answer) => {
    if (await run(job, isNew, again)) setText("");
  };
  const short = amount !== null && snap.sync === "ok" && amount > snap.balance;
  const deposits = snap.events.filter((e) => e.action === 0);
  const people = new Set(deposits.map((e) => e.account)).size;
  const same = amount !== null && amount > 0n && deposits.some((e) => e.amount === amount.toString());
  const depositor = target !== null && deposits.some((e) => e.account === target);
  const ready = poolLive() && target !== null && amount !== null && amount > 0n && !short && snap.sync === "ok";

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
              <label htmlFor="amount">You withdraw</label>
              <input id="amount" className="nd-big" inputMode="decimal" placeholder="0" autoComplete="off" maxLength={14} value={full ? showAmount(snap.balance) : text} disabled={busy || full} onChange={(e) => setText(e.target.value.replace(/[^\d.]/g, ""))} />
              <small>{short ? `More than your private balance of ${showAmount(snap.balance)}.` : full ? "The pool is full, so everything goes out in whole notes." : "Any part of your private balance."}</small>
            </div>
          </div>
          <div className="nd-pad">
            <label className="nd-lab" htmlFor="to">Wallet that receives it</label>
            <textarea id="to" rows={2} className="nd-input !min-h-[64px] !resize-none break-all" spellCheck={false} autoComplete="off" placeholder="0x…" value={to} disabled={busy} onChange={(e) => setTo(e.target.value.trim())} />
            {to && !target ? <p className="mt-2 text-[14px] text-err" role="alert">This is not a wallet address that can be paid.</p> : null}
            {address && to.toLowerCase() !== address.toLowerCase() ? <button type="button" className="nd-btn-line mini mt-2 !bg-white" disabled={busy} onClick={() => setTo(address)}>Use the connected wallet</button> : null}
          </div>
          <div className="nd-note warn" data-testid="link-warning">
            <p>Public for good: the receiving wallet, the amount, the time, and the wallet that sends this transaction{address ? <> (yours: <span className="whitespace-nowrap">{shortAddress(address)}</span>)</> : null}.</p>
            {other ? <p className="mt-1" data-testid="two-wallets">You send this from another wallet than the one that receives. Everyone will see the two next to each other.</p> : null}
            {snap.sync === "ok" ? <p className="mt-1">{deposits.length ? `So far ${plural(deposits.length, "deposit")} from ${plural(people, "wallet")}. ` : ""}{people < SMALL_CROWD ? "With so few, it is easy to guess where this money came from." : "Equal amounts and close times still make it easy to guess where this money came from."}{same ? " This exact amount was also deposited once, which makes the link obvious." : ""}{depositor ? " This wallet has also made a deposit." : ""}</p> : null}
          </div>
          <SendButton ready={ready} busy={busy} label={full ? "Take everything out" : "Withdraw"} go={() => void finish(full ? newExit(target!) : newWithdrawal(amount!, target!), true)} />
        </>
      )}
    </KeyGate>
  );
}
