"use client";

import { useState } from "react";
import { FileDrop } from "@/components/app/FileDrop";
import { NotDeployed } from "@/components/app/parts";
import { explorerTx } from "@/config/brand";
import { POOL_ADDRESS, POOL_TOKEN, poolLive } from "@/config/contracts";
import { Unlock } from "@/components/app/KeyGate";
import { useBox, useEngine } from "@/components/app/useEngine";
import { getSnapshot, sync, takeReceipt, type Taking } from "@/lib/engine";
import { KEEP_RECEIPT } from "@/lib/copy";
import { checkReceipt, findCommitment, type Receipt } from "@/lib/receipt";

type Result = { kind: "bad" | "unknown"; why: string } | { kind: "missing" | "found"; receipt: Receipt; amount: string; tx?: string; block?: number };

const TAKEN: Record<Taking, string> = {
  added: `Added to your private balance in this browser. ${KEEP_RECEIPT}`,
  locked: "The key was locked or changed before this was finished. Open it and load the receipt again.",
  had: "This payment is already in your private balance.",
  spent: "This payment is yours and you have already spent it.",
  "not-yours": "This payment belongs to another key than the one that is open.",
  missing: "No transaction of the pool contains this payment.",
};

/** A sender can write a useless envelope and still hold a true receipt. With the receipt, the receiver gets the money anyway. */
function Mine({ receipt }: { receipt: Receipt }) {
  const snap = useEngine();
  const [box] = useBox();
  const [said, setSaid] = useState<Taking | null>(null);
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  const take = async () => {
    setBusy(true);
    setFailed("");
    try {
      setSaid(await takeReceipt(receipt));
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "This did not work. Keep this receipt and try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-4 grid gap-3" data-testid="receipt-mine">
      <p className="text-[15px] leading-[22px] text-[#565d5e]">Is this payment to you, and missing from your balance? Then the sender wrote an envelope your key cannot open. This file and your key are enough to use the money.</p>
      <p className="nd-note warn" data-testid="keep-receipt"><b>Keep this receipt.</b> {KEEP_RECEIPT}</p>
      {snap.open ? <button type="button" className="nd-btn-line mini justify-self-start !bg-white" disabled={busy || (said !== null && said !== "locked")} onClick={() => void take()}>Check with my key</button> : box ? <Unlock /> : <p className="text-[15px]">Load your key on the account page first, then choose this file again.</p>}
      {failed ? <p className="nd-note bad" role="alert">{failed}</p> : said ? <p className="nd-note" role="status" data-testid="receipt-taken">{TAKEN[said]}</p> : null}
    </div>
  );
}

export function ReceiptPanel() {
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const check = async (text: string) => {
    setResult(null);
    const c = checkReceipt(text, POOL_ADDRESS);
    if (!c.ok) return setResult({ kind: "bad", why: c.why });
    setBusy(true);
    try {
      await sync();
      const e = findCommitment(getSnapshot().events, c.receipt.commitment);
      setResult({ kind: e ? "found" : "missing", receipt: c.receipt, amount: c.amount, ...(e ? { tx: e.tx, block: e.block } : {}) });
    } catch (e) {
      setResult({ kind: "unknown", why: e instanceof Error ? e.message : "The chain could not be reached." });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="nd-app">
      <div className="nd-card">
        <div className="nd-stack">
          {poolLive() ? null : <NotDeployed what="there are no receipts to check" />}
          <div className="nd-pad"><FileDrop label="Choose a receipt file" accept=".json,application/json" max={10_000} onText={(t) => void (poolLive() && check(t))} note={busy ? "Reading the pool…" : "Checked in this browser. It is not uploaded."} /></div>
          {result?.kind === "bad" ? <p className="nd-note bad" role="alert" data-testid="receipt-bad"><b>Not valid.</b> {result.why}</p> : null}
          {result?.kind === "unknown" ? <p className="nd-note bad" role="alert" data-testid="receipt-unknown"><b>Not checked.</b> The list of transactions is not complete, so nothing can be said about this receipt. {result.why}</p> : null}
          {result?.kind === "missing" ? <p className="nd-note bad" role="alert" data-testid="receipt-missing"><b>Not on chain.</b> The numbers in the file fit together, but no transaction of the pool contains this payment.</p> : null}
          {result?.kind === "found" ? (
            <div className="nd-pad" data-testid="receipt-found">
              <h2>This payment is on chain</h2>
              <div className="nd-rows mt-2">
                <div><span>Amount</span><span>{result.amount} {POOL_TOKEN.symbol}</span></div>
                <div><span>Block</span><span>{result.block?.toLocaleString("en-US")}</span></div>
                <div><span>Paid to</span><span className="nd-hash">{result.receipt.address}</span></div>
                {result.receipt.memo ? <div><span>Memo, as written in the file</span><span>{result.receipt.memo}</span></div> : null}
              </div>
              <a className="nd-link mt-3 inline-block" href={explorerTx(result.tx!)} target="_blank" rel="noreferrer">View transaction</a>
              <p className="mt-3 text-[13px] leading-[18px] text-[#565d5e]">Checked against the chain: the amount and the spending half of the address. The memo and the reading half of the address are only claims of whoever made the file. The file does not name the payer, but the transaction does: everyone can see which wallet sent it, and when.</p>
              <Mine key={result.receipt.commitment} receipt={result.receipt} />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
