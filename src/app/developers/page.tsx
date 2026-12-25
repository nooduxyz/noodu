import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";
import { BRAND, CHAIN, hasGithub } from "@/config/brand";
import { RULES, poolSentence } from "@/config/contracts";
import { NOT_REVIEWED } from "@/lib/copy";
import { pageMeta } from "@/lib/seo";

const LEDE = "One contract, five calls that move money, and three addresses that answer with JSON. An SDK is planned, not built.";
export const metadata = pageMeta({ path: "/developers", title: `Contract calls | ${BRAND.name}`, description: LEDE });

/** Gas: runs on a fork of the chain, 25 December 2026. */
const CALLS: [string, string][] = [
  ["deposit(t, amount)", "Public: takes USDG from the caller and adds two notes. About 3.83 M gas."],
  ["send(t)", "Moves money from notes to notes. Anyone may submit it. About 3.44 M gas."],
  ["payout(b)", `Pays up to ${RULES.perPayout} people and gives change, always as 16 notes. About 3.86 M gas.`],
  ["withdraw(t, amount, to)", "Public: pays a wallet that is part of the proof. About 3.49 M gas."],
  ["exit(t, amount, to)", `Pays out whole notes, only after all ${RULES.maxGroups.toLocaleString("en-US")} transactions of the pool are used.`],
];
const ANSWERS: [string, string][] = [
  ["/api/proof", "Status, contract addresses, sha256 of every contract and prover file, limits, public totals."],
  ["/api/events?page=0", "The pool's transactions as the chain shows them, 100 per page, the same for everyone."],
  ["/api/health", "Whether the server is up and reaches the chain."],
];

export default function Page() {
  return (
    <div className="nd-page nd-container">
      <PageHead title="Contract calls" lede={LEDE} status />
      <div className="nd-prose" data-stagger>
        <section>
          <h2>Where it runs</h2>
          <p>{CHAIN.name}, chain id {CHAIN.id}. {poolSentence()}</p>
          <p>{NOT_REVIEWED} Tell people that before you put it in front of them.</p>
        </section>
        <section>
          <h2>Calls that move money</h2>
          <p>Each one takes a root the pool has had, two nullifiers, the new commitments, the encrypted notes and a proof. The contract emits one event, Transaction, for all of them.</p>
          <div className="nd-rows mt-2">{CALLS.map(([a, b]) => <div key={a} className="!grid"><span className="nd-hash !text-ink">{a}</span><span className="text-[#565d5e]">{b}</span></div>)}</div>
        </section>
        <section>
          <h2>What a proof is tied to</h2>
          <p>The chain, the pool, the action, the account, the amount and the encrypted notes. Change one of them and the contract refuses the proof. Your program needs no permission from us, because the contract has no list of callers and no owner.</p>
          <p>Proofs are UltraHonk with zero knowledge, from two circuits written in Noir. The browser files are served from this site, and /api/proof lists the hash of each.</p>
        </section>
        <section>
          <h2>Answers as JSON</h2>
          <div className="nd-rows">{ANSWERS.map(([a, b]) => <div key={a} className="!grid"><a className="nd-link nd-hash" href={a}>{a}</a><span className="text-[#565d5e]">{b}</span></div>)}</div>
          <p className="mt-3">They need no key and have request limits. Take the list of transactions from the chain if it matters, and use ours to compare.</p>
        </section>
        <section>
          <h2>Source and SDK</h2>
          <p>{hasGithub ? <>The circuits, the contracts and this site are open under the MIT license: <a className="nd-link" href={BRAND.github} target="_blank" rel="noreferrer">repository</a>.</> : "The circuits, the contracts and this site are written to be open under the MIT license. The public repository is not online yet."}</p>
          <p>An SDK for other apps belongs to stage 3 and has no date. <Link className="nd-link" href="/roadmap">Roadmap</Link> · <Link className="nd-link" href="/how-it-works">How a payout works</Link></p>
        </section>
      </div>
    </div>
  );
}
