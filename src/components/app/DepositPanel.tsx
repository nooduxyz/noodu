"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { encodeFunctionData } from "viem";
import { KeyGate } from "@/components/app/KeyGate";
import { StageNote } from "@/components/app/JobView";
import { NeedWallet, TxNote } from "@/components/app/parts";
import { useBusyGuard, useEngine } from "@/components/app/useEngine";
import { useTx } from "@/components/app/useTx";
import { DotIcon } from "@/components/dots/Icon";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useLocalStore } from "@/components/wallet/useLocalStore";
import { explorerTx } from "@/config/brand";
import { POOL_ADDRESS, RULES, POOL_TOKEN, TOKEN_ADDRESS, poolLive } from "@/config/contracts";
import { parseAmount, showAmount } from "@/lib/amount";
import { storageKey } from "@/config/storage";
import { explain, read, readMany } from "@/lib/client";
import { ISSUER_POWER, RISKS } from "@/lib/copy";
import { takeDraft } from "@/lib/draft";
import { deposit, poolIsFull, type Stage } from "@/lib/engine";
import { POOL_ABI, TOKEN_ABI } from "@/lib/pool";

export function DepositPanel() {
  return (
    <KeyGate>
      {poolLive() ? <NeedWallet why="A deposit comes from a wallet, and everyone can see which one."><Form /></NeedWallet> : <button type="button" className="nd-btn" disabled>Deposit</button>}
    </KeyGate>
  );
}

/** What this browser has accepted. Raise the number when RISKS changes, and everybody is asked again. */
const RISKS_VERSION = 1;

function Form() {
  const { address, sendTransaction, balance } = useWallet();
  const [text, setText] = useState(() => takeDraft("/deposit"));
  const [funds, setFunds] = useState<{ held: bigint; allowed: bigint } | null>(null);
  const [inPool, setInPool] = useState<bigint | null>(null);
  const [accepted, setAccepted] = useLocalStore<number>(storageKey("risks"), 0);
  const [ticked, setTicked] = useState(false);
  const [stage, setStage] = useState<Stage | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ tx: string; amount: bigint } | null>(null);
  useEngine(); // poolIsFull() reads the same state
  const used = poolIsFull();
  const { state, run, busy, setState } = useTx();
  const working = busy || stage !== null;
  useBusyGuard(working);

  const load = useCallback(async () => {
    if (!address) return;
    void read<bigint>({ to: POOL_ADDRESS, abi: POOL_ABI, fn: "held" }).then(setInPool, () => setInPool(null));
    const [held, allowed] = await readMany([
      { to: TOKEN_ADDRESS, abi: TOKEN_ABI, fn: "balanceOf", args: [address] },
      { to: TOKEN_ADDRESS, abi: TOKEN_ABI, fn: "allowance", args: [address, POOL_ADDRESS] },
    ]).catch(() => [null, null]);
    if (typeof held === "bigint" && typeof allowed === "bigint") setFunds({ held, allowed });
  }, [address]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const amount = parseAmount(text);
  const over = amount !== null && amount > RULES.maxDeposit;
  const short = amount !== null && funds !== null && amount > funds.held;
  const room = inPool === null ? null : inPool >= RULES.maxHeld ? 0n : RULES.maxHeld - inPool;
  const full = amount !== null && room !== null && amount > room;
  const agreed = accepted === RISKS_VERSION || ticked;
  const ready = amount !== null && amount > 0n && !over && !short && !full && funds !== null && agreed && !used;
  const approved = ready && funds.allowed >= amount;
  const call = (fn: string, args: unknown[] = []) => encodeFunctionData({ abi: TOKEN_ABI, functionName: fn, args } as never);

  const go = async () => {
    if (!ready || !address) return;
    setError("");
    setDone(null);
    if (accepted !== RISKS_VERSION) setAccepted(RISKS_VERSION);
    // Exactly this amount, never an open approval.
    if (!approved) {
      if (await run(TOKEN_ADDRESS, call("approve", [POOL_ADDRESS, amount]))) await load();
      return;
    }
    setState({ step: "idle" });
    setStage({ step: "sync", part: 1, parts: 1, merge: false });
    try {
      const tx = await deposit(amount, { address, send: sendTransaction }, setStage);
      setDone({ tx, amount });
      setText("");
    } catch (e) {
      setError(explain(e));
    } finally {
      setStage(null);
      void load();
    }
  };

  return (
    <div className="nd-stack">
      <div className="nd-fieldbox">
        <span className="nd-token"><DotIcon name="token" size={18} />{POOL_TOKEN.symbol}</span>
        <div className="min-w-0">
          <label htmlFor="amount">You deposit</label>
          <input id="amount" className="nd-big" inputMode="decimal" placeholder="0" autoComplete="off" maxLength={14} value={text} disabled={working} onChange={(e) => setText(e.target.value.replace(/[^\d.]/g, ""))} />
          <small>In your wallet: {funds ? showAmount(funds.held) : "—"} {POOL_TOKEN.symbol}{over ? `. One deposit holds at most ${showAmount(RULES.maxDeposit)}.` : short ? ". That is less than this amount." : full ? ". That is more than the pool has room for." : ""}</small>
        </div>
      </div>
      <div className="nd-rows" data-testid="limits">
        <div><span>One deposit</span><span>at most {showAmount(RULES.maxDeposit)} {POOL_TOKEN.symbol}</span></div>
        <div><span>The whole pool</span><span>at most {showAmount(RULES.maxHeld)} {POOL_TOKEN.symbol}</span></div>
        <div><span>Room left now</span><span data-testid="room">{room === null ? "—" : `${showAmount(room)} ${POOL_TOKEN.symbol}`}</span></div>
      </div>
      {used ? <p className="nd-note bad" data-testid="pool-used">The pool has used all its transactions and takes no new deposits. Only exits work now, on the withdraw page.</p> : null}
      {balance !== null && Number(balance) === 0 ? <p className="nd-note">Your wallet has no ETH on Robinhood Chain to pay for gas.</p> : null}
      <p className="nd-note warn">Public for good: your wallet address, the amount and the time of this deposit.</p>
      <p className="nd-note warn" data-testid="issuer">{ISSUER_POWER}</p>
      {accepted === RISKS_VERSION ? null : (
        <div className="nd-note warn" data-testid="risks">
          <b>Before your first deposit</b>
          <ul className="mt-2 grid list-disc gap-1 pl-5">{RISKS.map((r) => <li key={r}>{r}</li>)}</ul>
          <label className="nd-check mt-3"><input type="checkbox" data-testid="accept-risks" checked={ticked} disabled={working} onChange={(e) => setTicked(e.target.checked)} /><span>I have read this, my money is lawful, and I accept that I can lose all of it.</span></label>
        </div>
      )}
      <TxNote state={state} done="Confirmed." />
      <StageNote stage={stage} />
      {error ? <p className="nd-note bad" role="alert" data-testid="error">{error}</p> : null}
      {done ? <p className="nd-note" data-testid="done">{showAmount(done.amount)} {POOL_TOKEN.symbol} is in your private balance. <a className="nd-link" href={explorerTx(done.tx)} target="_blank" rel="noreferrer">View transaction</a>. Next: <Link className="nd-link" href="/payout">pay from a file</Link>.</p> : null}
      <button type="button" className="nd-btn" disabled={!ready || working} onClick={go} data-testid="go">{working ? "Working…" : ready && !approved ? "1 of 2: approve this amount" : ready ? "2 of 2: deposit" : "Deposit"}</button>
    </div>
  );
}
