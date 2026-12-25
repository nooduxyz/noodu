import { PageHead } from "@/components/site/PageHead";
import { BRAND } from "@/config/brand";
import { poolSentence } from "@/config/contracts";
import { pageMeta } from "@/lib/seo";

const LEDE = "Stage 1 is a small pool on mainnet. The later stages are planned, without dates.";
export const metadata = pageMeta({ path: "/roadmap", title: `Roadmap | ${BRAND.name}`, description: LEDE });

const STAGES = [
  { tag: "Now", title: "Stage 1: small mainnet pool", points: ["USDG only, at most 500 in one deposit and 10,000 in the pool", "Deposit, private send, payout from a CSV file, withdrawal", "Proofs made in the browser", "Receipts for single payments"] },
  { tag: "Planned", title: "Stage 2: a larger pool", points: ["Outside review of circuits and contracts first", "Then higher limits, in a new pool, because nobody can raise those of the first", "Screening of wallets before a deposit", "A view key, to show an accountant the payments without the power to spend", "A relayer, so that a payment does not need a wallet of your own to pay its gas"] },
  { tag: "Planned", title: "Stage 3: more uses", points: ["Private vesting", "Other tokens", "An SDK for other apps"] },
];

export default function Page() {
  return (
    <div className="nd-page nd-container">
      <PageHead title="Roadmap" lede={LEDE} />
      <div className="nd-prose" data-stagger>
        {STAGES.map((s) => (
          <section key={s.title}>
            <span className={`nd-tag ${s.tag === "Now" ? "" : "grey"}`}>{s.tag}</span>
            <h2 className="mt-3">{s.title}</h2>
            <ul>{s.points.map((p) => <li key={p}>{p}</li>)}</ul>
            {s.tag === "Now" ? <p>{poolSentence()}</p> : null}
          </section>
        ))}
      </div>
    </div>
  );
}
