import { AppFrame } from "@/components/app/AppFrame";
import { PayoutPanel } from "@/components/app/PayoutPanel";
import { SimulationPanel } from "@/components/app/SimulationPanel";
import { PageHead } from "@/components/site/PageHead";
import { BRAND } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

const LEDE = "One file, up to 150 payments. The list is encrypted in this browser before anything goes on chain.";
export const metadata = pageMeta({ path: "/payout", title: `Pay a team | ${BRAND.name}`, description: LEDE });

export default function Page() {
  return (
    <div className="nd-page nd-container">
      <PageHead title="Pay a team" lede={LEDE} status />
      <AppFrame wide closed="nothing can be paid. With a key you can already check a file"><PayoutPanel /></AppFrame>
      <section id="try" className="nd-app wide scroll-mt-24" aria-labelledby="try-title">
        <h2 id="try-title" className="nd-h2 mt-8 text-center">Try it without a wallet</h2>
        <div className="nd-card"><SimulationPanel /></div>
      </section>
    </div>
  );
}
