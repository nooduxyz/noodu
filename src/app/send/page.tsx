import { AppFrame } from "@/components/app/AppFrame";
import { SendPanel } from "@/components/app/SendPanel";
import { PageHead } from "@/components/site/PageHead";
import { BRAND } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

const LEDE = "The transaction is public. Who receives it and how much is not.";
export const metadata = pageMeta({ path: "/send", title: `Send | ${BRAND.name}`, description: LEDE });

export default function Page() {
  return (
    <div className="nd-page nd-container">
      <PageHead title="Pay one person" lede={LEDE} status />
      <AppFrame closed="nothing can be sent"><SendPanel /></AppFrame>
    </div>
  );
}
