import { AppFrame } from "@/components/app/AppFrame";
import { AccountPanel } from "@/components/app/AccountPanel";
import { PageHead } from "@/components/site/PageHead";
import { BRAND } from "@/config/brand";
import { pageMeta } from "@/lib/seo";

const LEDE = "Make a key in this browser, share your address, and see what was paid to you.";
export const metadata = pageMeta({ path: "/account", title: `Your account | ${BRAND.name}`, description: LEDE });

export default function Page() {
  return (
    <div className="nd-page nd-container">
      <PageHead title="Your account" lede={LEDE} status />
      <AppFrame closed="there is no balance yet. You can already make a key"><AccountPanel /></AppFrame>
    </div>
  );
}
