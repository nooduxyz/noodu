import { ReceiptPanel } from "@/components/app/ReceiptPanel";
import { PageHead } from "@/components/site/PageHead";
import { BRAND } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

const LEDE = "Someone gave you a NOODU receipt? Check it against the chain. No wallet and no key needed.";
export const metadata = pageMeta({ path: "/receipt", title: `Check a receipt | ${BRAND.name}`, description: LEDE });

export default function Page() {
  return (
    <div className="nd-page nd-container">
      <PageHead title="Check a receipt" lede={LEDE} status />
      <ReceiptPanel />
    </div>
  );
}
