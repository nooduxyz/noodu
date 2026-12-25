import { AppFrame } from "@/components/app/AppFrame";
import { DepositPanel } from "@/components/app/DepositPanel";
import { PageHead } from "@/components/site/PageHead";
import { BRAND } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

const LEDE = "Move USDG from a wallet into your private balance. At most 500 at a time.";
export const metadata = pageMeta({ path: "/deposit", title: `Deposit | ${BRAND.name}`, description: LEDE });

export default function Page() {
  return (
    <div className="nd-page nd-container">
      <PageHead title="Deposit once" lede={LEDE} status />
      <AppFrame closed="nothing can be deposited"><DepositPanel /></AppFrame>
    </div>
  );
}
