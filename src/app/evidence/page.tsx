import { EvidencePanel } from "@/components/app/EvidencePanel";
import { PageHead } from "@/components/site/PageHead";
import { BRAND, CHAIN, explorerAddress, explorerTx } from "@/config/brand";
import { EVIDENCE_TXS, LIBRARIES, PAYOUT_VERIFIER, POOL_ADDRESS, TOKEN_ADDRESS, TRANSFER_VERIFIER, poolLive, poolSentence } from "@/config/contracts";
import creation from "@/lib/contracts/creation.json";
import { LIBRARY_NOTE, NOT_REVIEWED } from "@/lib/copy";
import { ATTACKS, CHECKED, PROVING } from "@/lib/evidence";
import { pageMeta } from "@/lib/seo";

const LEDE = "What was tested, with what result, and a proof you can make yourself.";
export const metadata = pageMeta({ path: "/evidence", title: `Test results | ${BRAND.name}`, description: LEDE });

export default function Page() {
  const live = [["NooduPool", POOL_ADDRESS], ["USDG, not ours", TOKEN_ADDRESS], ["Transfer verifier", TRANSFER_VERIFIER], ["Payout verifier", PAYOUT_VERIFIER], ["RelationsLib", LIBRARIES.RelationsLib], ["ZKTranscriptLib", LIBRARIES.ZKTranscriptLib], ["PoseidonT3", LIBRARIES.PoseidonT3]].filter(([, a]) => a);
  return (
    <div className="nd-page nd-container">
      <PageHead title="Test results" lede={LEDE} status />
      <div className="nd-app wide"><div className="nd-card"><EvidencePanel /></div></div>
      <div className="nd-prose !mt-3">
        <section>
          <h2>Attacks we tried</h2>
          <p>With real proofs against the compiled contracts and in the running app, on a local copy of Robinhood Chain with the real USDG, {CHECKED.date}.</p>
          <div className="nd-rows mt-2">{ATTACKS.map(([a, b]) => <div key={a}><span>{a}</span><span>{b}</span></div>)}</div>
        </section>
        <section>
          <h2>Test runs</h2>
          <div className="nd-rows">{CHECKED.runs.map(([a, b]) => <div key={a}><span>{a}</span><span>{b}</span></div>)}</div>
          <p className="mt-3">{NOT_REVIEWED} Our own tests are not a substitute for one.</p>
        </section>
        <section>
          <h2>Time to make a proof</h2>
          <p>Measured in Chrome on our own computer, {CHECKED.date}. We have not measured a phone yet. Expect it to be slower, and a phone with little memory may fail.</p>
          <div className="nd-rows mt-2">{PROVING.map(([a, b]) => <div key={a}><span>{a}</span><span>{b}</span></div>)}</div>
        </section>
        <section>
          <h2>Contracts</h2>
          <p>{poolSentence()}</p>
          {poolLive() ? <div className="nd-rows mt-2">{live.map(([n, a]) => <div key={n}><span>{n}</span><a className="nd-link nd-hash" href={explorerAddress(a)} target="_blank" rel="noreferrer">{a}</a></div>)}</div> : null}
          <p className="mt-3">{LIBRARY_NOTE}</p>
          <p className="mt-3">sha256 of the creation code, before library addresses are filled in:</p>
          <div className="nd-rows mt-2">{creation.map((c) => <div key={c.name}><span>{c.name}</span><span className="nd-hash">{c.sha256}</span></div>)}</div>
        </section>
        <section>
          <h2>Transactions on Robinhood Chain</h2>
          {EVIDENCE_TXS.length ? <div className="nd-rows">{EVIDENCE_TXS.map((t) => <div key={t.hash}><span>{t.what}</span><a className="nd-link nd-hash" href={explorerTx(t.hash)} target="_blank" rel="noreferrer">{t.hash}</a></div>)}</div> : <p>None yet.</p>}
          <p className="mt-3">Everything above as data: <a className="nd-link" href="/api/proof">/api/proof</a>. The chain in its own words: <a className="nd-link" href={CHAIN.explorer} target="_blank" rel="noreferrer">explorer</a>.</p>
        </section>
      </div>
    </div>
  );
}
