"use client";

import { useMemo, useState } from "react";
import { useReady } from "@/components/app/useReady";
import { shortAddress } from "@/config/brand";
import { POOL_TOKEN, RULES, poolLive } from "@/config/contracts";
import { showAmount } from "@/lib/amount";
import { readCsv, type Row } from "@/lib/csv";
import { ERROR_WORDS } from "@/lib/client";
import { plural } from "@/lib/format";
import { PLAY_BALANCE, askPool, askVerifier, makeExample, makePayout, opens, tooMuch, type Example, type Verdict } from "@/lib/simulate";
import { proveInBrowser, warmProver } from "@/lib/zk/browser";
import { EXAMPLE_PREFIX, keysFrom, newSeed } from "@/lib/zk/keys";
import { oneDigitChanged, type Built } from "@/lib/zk/transaction";

type Line = { what: string; want: "accepted" | "refused"; got: Verdict; note: string };
type Result = { rows: Row[]; total: bigint; built: Built; proofBytes: number; seconds: string; finds: string[]; stranger: number; lines: Line[] };

const words = (v: Verdict) => (v.is === "none" ? "no answer" : v.is);

/** The real payout flow with a balance that does not exist. It has no wallet button and no way to send. */
export function SimulationPanel() {
  const ready = useReady();
  const [example, setExample] = useState<Example | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const file = useMemo(() => (text.trim() ? readCsv(text, EXAMPLE_PREFIX) : null), [text]);
  const stop = file && !file.problems.length ? tooMuch(file.rows, file.total) : null;
  const good = file !== null && !file.problems.length && !stop;

  const load = async () => {
    setError("");
    setResult(null);
    try {
      const e = await makeExample();
      setExample(e);
      setText(e.csv);
    } catch {
      setError("This browser could not make the example keys.");
    }
  };
  const run = async () => {
    if (!good || !example) return;
    setError("");
    setResult(null);
    try {
      setBusy("Loading the prover…");
      await warmProver(["payout"]);
      setBusy("Making the proof…");
      const { built } = await makePayout(file.rows);
      const { proof, ms } = await proveInBrowser(built);
      setBusy("Trying the keys…");
      const found = await Promise.all(example.people.map((p) => opens(p, built)));
      const finds = found.map((n) => (n.length ? `opens ${n.length} of ${built.sealed.length}: ${n.map((x) => `${showAmount(x.amount)} ${POOL_TOKEN.symbol}${x.memo ? `, ${x.memo}` : ""}`).join("; ")}` : `opens 0 of ${built.sealed.length}`));
      const stranger = (await opens(await keysFrom(newSeed()), built)).length;
      setBusy("Asking the contracts…");
      // One after the other: the public RPC limits how fast one address may ask.
      const yes = await askVerifier(built, proof);
      const no = await askVerifier(built, oneDigitChanged(proof));
      const pool = await askPool(built, proof);
      setResult({
        rows: file.rows, total: file.total, built, proofBytes: (proof.length - 2) / 2, seconds: (ms / 1000).toFixed(1), finds, stranger,
        lines: [
          { what: "The live payout verifier reads your proof", want: "accepted", got: yes, note: "" },
          { what: "The same proof with one digit changed", want: "refused", got: no, note: "" },
          { what: "The live pool, as it is", want: "refused", got: pool.now, note: "It has no such balance. That is correct: this money does not exist." },
          { what: "The live pool, told for this one question that the balance is in it", want: "accepted", got: pool.told, note: "One value in its storage is pretended. Its code and everything else are real. It keeps nothing from the question." },
        ],
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The simulation stopped.");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="nd-stack" data-testid="sim">
      <div className="nd-pad">
        <span className="nd-tag">Simulation</span>
        <p className="mt-3 text-[15px] leading-[22px] text-[#565d5e]">Load an example file, and this browser makes a real payout proof for it, from a throwaway balance of {showAmount(PLAY_BALANCE)} {POOL_TOKEN.symbol} that does not exist. Then the contracts on Robinhood Chain are asked what they think of it.</p>
        <p className="mt-2 text-[15px] leading-[22px] text-[#565d5e]">No wallet and no money. Nothing is sent, and nothing is stored on the chain. The prover is about 11 MB, loaded once from this site. The questions go to a public RPC, which sees your IP address.</p>
        <button type="button" className={`${example ? "nd-btn-line !bg-white" : "nd-btn"} mt-4 w-full`} disabled={!ready || Boolean(busy)} onClick={() => void load()} data-testid="sim-load">{example ? "Load a new example" : "Load the example file"}</button>
      </div>
      {example ? (
        <div className="nd-pad">
          <label className="nd-lab" htmlFor="sim-csv">Example file. You can change it</label>
          <textarea id="sim-csv" className="nd-input" spellCheck={false} autoComplete="off" value={text} disabled={Boolean(busy)} onChange={(e) => { setText(e.target.value); setResult(null); }} />
          <p className="mt-2 text-[13px] leading-[18px] text-[#565d5e]">These addresses start with {EXAMPLE_PREFIX}1 and belong to keys this page has just made up. The real forms refuse them.</p>
          {file?.problems.length ? <ul className="nd-note bad mt-3 grid gap-1" role="alert" data-testid="sim-problems">{file.problems.map((p, i) => <li key={i}>{p.line ? `Line ${p.line}: ` : ""}{p.text}</li>)}</ul> : null}
          {stop ? <p className="nd-note bad mt-3" role="alert" data-testid="sim-stop">{stop}</p> : null}
          {good ? <h3 className="mt-4" data-testid="sim-total">{plural(file.rows.length, "example payment")}, {showAmount(file.total)} {POOL_TOKEN.symbol}</h3> : null}
          <button type="button" className="nd-btn mt-4 w-full" disabled={!good || Boolean(busy) || !poolLive()} onClick={() => void run()} data-testid="sim-run">{busy || "Run the simulation"}</button>
        </div>
      ) : null}
      {error ? <p className="nd-note bad" role="alert" data-testid="sim-error"><b>Not finished.</b> {error}</p> : null}
      {result ? <Outcome r={result} /> : null}
    </div>
  );
}

function Outcome({ r }: { r: Result }) {
  return (
    <>
      <div className="nd-pad" role="status" data-testid="sim-lines">
        <h3>What the contracts answer</h3>
        <p className="mt-1 text-[14px] leading-5 text-[#565d5e]">Proof of {r.proofBytes.toLocaleString("en-US")} bytes, made and checked here in {r.seconds} s.</p>
        <ul className="nd-list mt-2">
          {r.lines.map((l) => (
            <li key={l.what} data-got={l.got.is}>
              <span className="min-w-0">{l.what}{l.got.is === "none" ? <small>{l.got.why} So nothing can be said about this line.</small> : l.got.is !== l.want ? <small>This is not the answer we expect here{l.got.is === "refused" ? `: ${ERROR_WORDS[l.got.error] ?? l.got.error}` : "."}</small> : l.note ? <small>{l.note}</small> : null}</span>
              <span className={l.got.is === l.want ? "" : "text-err"}>{words(l.got)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="nd-both" data-testid="sim-both">
        <div className="nd-pad" data-testid="sim-payer">
          <h3>What the payer sees</h3>
          <ul className="nd-list mt-2">
            {r.rows.map((x) => <li key={x.line}><span className="min-w-0"><span className="nd-hash">{shortAddress(x.address, 18, 6)}</span>{x.memo ? <small>{x.memo}</small> : null}</span><span>{showAmount(x.amount)}</span></li>)}
            <li><span>Paid in total</span><span>{showAmount(r.total)}</span></li>
            <li><span>Back to the payer</span><span>{showAmount(PLAY_BALANCE - r.total)}</span></li>
          </ul>
        </div>
        <div className="nd-pad" data-testid="sim-outsider">
          <h3>What everyone else would see</h3>
          <ul className="nd-list mt-2">
            <li><span>Kind</span><span>payout</span></li>
            <li><span>Wallet that sends it, and when</span><span>public</span></li>
            <li><span>People paid</span><span>1 to {RULES.perPayout}</span></li>
          </ul>
          <p className="mt-3 text-[13px] leading-[18px] text-[#565d5e]">{r.built.sealed.length} notes, each a fingerprint and an envelope of the same size:</p>
          <ul className="nd-list nd-scroll !max-h-[176px]" tabIndex={0} aria-label="Notes as the chain would show them">
            {r.built.sealed.map((s, i) => <li key={r.built.commitments[i]}><span className="nd-hash">{shortAddress(r.built.commitments[i], 8, 6)}</span><span className="nd-hash">{Array.from(s.envelope.slice(0, 5), (b) => b.toString(16).padStart(2, "0")).join("")}…</span></li>)}
          </ul>
        </div>
      </div>
      <div className="nd-pad" data-testid="sim-keys">
        <h3>Who can open the envelopes</h3>
        <div className="nd-rows mt-1">
          {r.finds.map((f, i) => <div key={i}><span>Example person {i + 1}</span><span>{f}</span></div>)}
          <div><span>A stranger’s key</span><span>opens {r.stranger} of {r.built.sealed.length}</span></div>
        </div>
        <p className="nd-note warn mt-3">In a real payout this does not last by itself: a withdrawal shows the wallet, the amount and the time to everyone. With few users it is easy to guess which payment it came from.</p>
      </div>
    </>
  );
}
