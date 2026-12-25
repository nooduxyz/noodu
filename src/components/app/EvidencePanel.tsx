"use client";

import { useState } from "react";
import { CHAIN } from "@/config/brand";
import { POOL_ADDRESS } from "@/config/contracts";
import { checkInBrowser, proveInBrowser, threadsHere, warmProver } from "@/lib/zk/browser";
import { keysFrom, newSeed } from "@/lib/zk/keys";
import { build, oneDigitChanged, publicInputs } from "@/lib/zk/transaction";
import { NoteTree } from "@/lib/zk/tree";
import { useReady } from "@/components/app/useEngine";

type Row = { what: string; result: string; ok: boolean };
const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** Makes real proofs with throwaway keys, then breaks one. Nothing is sent anywhere. */
export function EvidencePanel() {
  const ready = useReady();
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const go = async () => {
    setRows([]);
    setError("");
    const add = (r: Row) => setRows((x) => [...x, r]);
    try {
      setBusy("Loading the prover…");
      const t0 = performance.now();
      const threads = await warmProver(["transfer", "payout"]);
      add({ what: `Prover loaded, ${threads} ${threads === 1 ? "thread" : "threads"}`, result: sec(performance.now() - t0), ok: true });

      const where = { chainId: CHAIN.id, pool: (POOL_ADDRESS || `0x${"11".repeat(20)}`) as `0x${string}` };
      const me = await keysFrom(newSeed());
      const tree = new NoteTree();
      setBusy("Proving a deposit…");
      const d = await build({ where, action: "deposit", keys: me, tree, spend: [], pay: [], account: `0x${"22".repeat(20)}`, amount: 150_000_000n });
      const one = await proveInBrowser(d);
      add({ what: "One deposit, proved and checked", result: sec(one.ms), ok: true });

      tree.addGroup(d.commitments.map(BigInt));
      const i = d.sealed.findIndex((s) => s.note.amount > 0n);
      const people = await Promise.all(Array.from({ length: 15 }, async () => ({ to: (await keysFrom(newSeed())).address, amount: 1_000_000n })));
      setBusy("Proving a payout to 15 people…");
      const p = await build({ where, action: "payout", keys: me, tree, spend: [{ ...d.sealed[i].note, commitment: d.sealed[i].commitment, index: i }], pay: people });
      const many = await proveInBrowser(p);
      add({ what: "One payout to 15 people, proved and checked", result: sec(many.ms), ok: true });

      setBusy("Changing one byte…");
      const inputs = publicInputs(p);
      const good = await checkInBrowser("payout", many.proof, inputs);
      const bad = await checkInBrowser("payout", oneDigitChanged(many.proof), inputs);
      add({ what: "The true proof", result: good ? "accepted" : "refused", ok: good });
      add({ what: "The same proof with one digit changed", result: bad ? "accepted" : "refused", ok: !bad });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The proof could not be made here.");
    } finally {
      setBusy("");
    }
  };
  return (
    <div className="nd-pad" data-testid="bench">
      <h2>Make a proof in this browser</h2>
      <p className="mt-1 text-[15px] leading-[22px] text-[#565d5e]">Uses throwaway keys and sends nothing. It loads about 11 MB from this site once. {ready ? `This browser gives the page ${threadsHere()} ${threadsHere() === 1 ? "thread" : "threads"}.` : ""}</p>
      {rows.length ? <div className="nd-rows mt-3">{rows.map((r) => <div key={r.what}><span>{r.what}</span><span data-ok={r.ok} className={r.ok ? "" : "text-err"}>{r.result}</span></div>)}</div> : null}
      {error ? <p className="nd-note bad mt-3" role="alert">{error}</p> : null}
      <button type="button" className="nd-btn mt-4 w-full" disabled={Boolean(busy) || !ready} onClick={go}>{busy || "Start"}</button>
    </div>
  );
}
