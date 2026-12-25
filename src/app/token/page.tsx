import { CaPill } from "@/components/site/CaPill";
import { PageHead } from "@/components/site/PageHead";
import { BRAND, LAUNCHPAD, TOKEN } from "@/config/brand";
import { POOL_TOKEN } from "@/config/contracts";
import { pageMeta } from "@/lib/seo";

const LEDE = `${BRAND.symbol} is the ${BRAND.name} token. Nothing in the app needs it.`;
export const metadata = pageMeta({ path: "/token", title: `${BRAND.symbol} token | ${BRAND.name}`, description: LEDE });

export default function Page() {
  return (
    <div className="nd-page nd-container">
      <PageHead title={`${BRAND.symbol} token`} lede={LEDE} />
      <div className="nd-prose" data-stagger>
        <section>
          <h2>{TOKEN.isLive ? "The only address" : "Not launched yet"}</h2>
          <p className="mb-4">{TOKEN.isLive ? "Any other address with this name is not ours." : "There is no contract address yet. If someone shows you one, it is not ours. When it exists, it appears here first."}</p>
          <CaPill testid="token-ca" />
          {TOKEN.isLive ? <a className="nd-btn mt-4" href={LAUNCHPAD.tokenUrl(BRAND.ca)} target="_blank" rel="noreferrer">Trade on {LAUNCHPAD.name}</a> : null}
        </section>
        <section>
          <span className="nd-tag grey">Concept</span>
          <h2 className="mt-3">Token features</h2>
          <p>Ideas, not built and without a date:</p>
          <ul><li>A lower fee for payouts, if a later stage has a fee. Stage 1 has none.</li><li>Larger files in one go.</li><li>Extra features for teams.</li></ul>
          <p>Withdrawals will never depend on holding a token.</p>
        </section>
        <section>
          <h2>Not to be confused</h2>
          <p>{POOL_TOKEN.symbol} is the dollar token that people deposit and get paid in. It comes from its own issuer and has nothing to do with {BRAND.symbol}.</p>
        </section>
      </div>
    </div>
  );
}
