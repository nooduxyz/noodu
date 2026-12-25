import { AssetTable } from "@/components/site/AssetTable";
import { BRAND } from "@/config/brand";
import { poolLive } from "@/config/contracts";
import { ISSUER_POWER } from "@/lib/copy";
import { pageMeta } from "@/lib/seo";

const LEDE = "What the pool takes in stage 1, and what it does not.";
export const metadata = pageMeta({ path: "/token-list", title: `Accepted token | ${BRAND.name}`, description: `${LEDE} USDG on Robinhood Chain, with small limits.` });

export default function Page() {
  return (
    <div className="nd-page nd-container nd-list-page">
      <h1>Accepted token</h1>
      <p className="lede">{LEDE}</p>
      <AssetTable />
      <div className="nd-before">
        <h2 className="nd-caps">Read this first</h2>
        <div>
          <p>{ISSUER_POWER} {poolLive() ? "" : "The contracts of the pool are not deployed yet."}</p>
          <p>Deposit through the app only. A token sent straight to the address of the pool, {BRAND.symbol} included, cannot be brought back by anyone.</p>
        </div>
      </div>
    </div>
  );
}
