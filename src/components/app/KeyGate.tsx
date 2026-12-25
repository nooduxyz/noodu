"use client";

import Link from "next/link";
import { useState } from "react";
import { useBox, useEngine, useReady } from "@/components/app/useEngine";
import { POOL_TOKEN, poolLive } from "@/config/contracts";
import { showAmount } from "@/lib/amount";
import { openKey, sync } from "@/lib/engine";
import { plural } from "@/lib/format";
import { openBox } from "@/lib/vault";
import { RefreshIcon } from "@/components/site/Icons";

export function Unlock() {
  const [box] = useBox();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState(false);
  if (!box) return null;
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setBad(false);
    const seed = await openBox(box, password);
    setPassword("");
    if (seed) await openKey(seed);
    else setBad(true);
    setBusy(false);
  };
  return (
    <form className="nd-pad" onSubmit={go} data-testid="unlock">
      <h2>Open your key</h2>
      <p className="mt-1 text-[15px] leading-[22px] text-[#565d5e]">The password is used on this device only. The key closes when you reload the page.</p>
      <label className="nd-lab mt-4" htmlFor="unlock-password">Password of the key file</label>
      <input id="unlock-password" className="nd-input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      {bad ? <p className="nd-note bad mt-2" role="alert">This password does not open the key.</p> : null}
      <button type="submit" className="nd-btn mt-3 w-full" disabled={busy || !password}>{busy ? "Opening…" : "Open"}</button>
    </form>
  );
}

/** Children only with an open key; otherwise the one step that gets there. */
export function KeyGate({ children, extra }: { children: React.ReactNode; extra?: React.ReactNode }) {
  const snap = useEngine();
  const ready = useReady();
  const [box] = useBox();
  if (snap.open) return <><Balance />{children}</>;
  if (ready && box) return <Unlock />;
  return (
    <div className="nd-pad" data-testid="need-key">
      <h2>First, a key</h2>
      <p className="mt-1 text-[15px] leading-[22px] text-[#565d5e]">Your private balance belongs to a key that is made in this browser. Making one takes a minute and needs no wallet.</p>
      <Link href="/account" className="nd-btn mt-4 w-full">Make or load a key</Link>
      {extra}
    </div>
  );
}

export function Balance() {
  const snap = useEngine();
  const busy = snap.sync === "busy";
  return (
    <div className="nd-pad flex flex-wrap items-center justify-between gap-x-4 gap-y-1" data-testid="balance" data-sync={snap.sync}>
      <div>
        <span className="nd-lab">Private balance</span>
        <b className="text-[28px] font-[450] leading-9 tracking-[-0.03em] text-ink">{snap.sync === "ok" || snap.balance > 0n ? showAmount(snap.balance) : "—"} <small className="text-[15px] text-muted">{POOL_TOKEN.symbol}</small></b>
      </div>
      {poolLive() ? (
        <button type="button" className="nd-btn-line mini !bg-white" disabled={busy} onClick={() => void sync().catch(() => undefined)}><RefreshIcon size={14} />{busy ? `Reading ${snap.groups ? `${plural(snap.groups, "transaction")}` : "the pool"}…` : "Refresh"}</button>
      ) : null}
      {snap.sync === "partial" ? <p className="nd-note bad w-full" role="alert" data-testid="partial"><b>Incomplete.</b> {snap.error} The balance above may be wrong, and nothing can be sent until this is solved.</p> : null}
      {snap.sync === "ok" && snap.source?.from === "site" ? <p className="nd-note warn w-full" role="alert" data-testid="via-site">The public RPC did not give the list of transactions, so it came from this site. Its length and tree root match the contract, but encrypted notes and spent marks could not be compared, so a payment to you could be hidden or shown wrong. Press Refresh to ask the chain again.</p> : null}
      {snap.sync === "ok" && snap.source?.from === "chain" ? <p className="w-full text-[13px] leading-[18px] text-[#565d5e]" data-testid="checked">{snap.groups ? `${plural(snap.groups, "transaction")} read from the chain. Length and tree root match the contract. ${snap.source.alsoSite ? `This site has the same list${snap.source.alsoSite < snap.groups ? ` up to number ${snap.source.alsoSite}` : ""}.` : "It could not be compared with this site's own list."}` : "The pool has no transactions yet."}</p> : null}
      {snap.sync === "error" ? <p className="nd-note bad w-full" role="alert">{snap.error}</p> : null}
    </div>
  );
}
