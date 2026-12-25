import { AppFrame } from "@/components/app/AppFrame";
import { WithdrawPanel } from "@/components/app/WithdrawPanel";
import { PageHead } from "@/components/site/PageHead";
import { BRAND } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

const LEDE = "Take money out of your private balance to any wallet, in one go or in parts.";
export const metadata = pageMeta({ path: "/withdraw", title: `Withdraw | ${BRAND.name}`, description: LEDE });

export default function Page() {
  return (
    <div className="nd-page nd-container">
      <PageHead title="Withdraw" lede={LEDE} status />
      <AppFrame closed="nothing can be withdrawn"><WithdrawPanel /></AppFrame>
    </div>
  );
}
