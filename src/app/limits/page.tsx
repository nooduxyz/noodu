import { PageHead } from "@/components/site/PageHead";
import { BRAND } from "@/config/brand";
import { POWERS } from "@/config/contracts";
import { BLOCKERS, CAPS, HIDDEN_FACTS, ISSUER_POWER, LINK_WARNING, LIST_GAP, LOSSES, NO_SCREENING, NOT_REVIEWED, PUBLIC_FACTS, REPORTS, VISIT_TIMES } from "@/lib/copy";
import { pageMeta } from "@/lib/seo";

const LEDE = "Deposits and withdrawals are public. Read what else can be seen, and how a balance can be lost.";
export const metadata = pageMeta({ path: "/limits", title: `What stays public | ${BRAND.name}`, description: LEDE });

export default function Page() {
  return (
    <div className="nd-page nd-container">
      <PageHead title="What stays public" lede={LEDE} status />
      <div className="nd-prose" data-stagger>
        <section><h2>Everyone can see</h2><ul>{PUBLIC_FACTS.map((f) => <li key={f.title}><b>{f.title}.</b> {f.body}</li>)}</ul></section>
        <section><h2>Not published</h2><ul>{HIDDEN_FACTS.map((f) => <li key={f.title}><b>{f.title}.</b> {f.body}</li>)}</ul></section>
        <section id="link">
          <h2>The link is often easy to guess</h2>
          <p>{LINK_WARNING}</p>
          <p>A few more people know things: the sender knows everyone it paid. A receiver recognises the payment to itself. A sender can also write a note that your key cannot find; ask for the receipt and open it on the receipt page. The host of this site sees your IP address. The public RPC sees your IP address together with your wallet and every transaction you make, also before you confirm it.</p>
          <p>{VISIT_TIMES}</p>
          <p>A receipt leads to the transaction of its payment, and so to the wallet that sent it. Give one only to somebody who may know that wallet.</p>
          <p>{LIST_GAP}</p>
        </section>
        <section id="losses"><h2>Ways to lose a balance for good</h2><ul>{LOSSES.map((l) => <li key={l}>{l}</li>)}</ul></section>
        <section><h2>Limits in the contract</h2><p>{CAPS}</p><p>{NOT_REVIEWED} {NO_SCREENING}</p></section>
        <section id="blocked"><h2>How the pool can be blocked</h2><p>Nobody loses money this way, but the pool can stop being useful.</p><ul>{BLOCKERS.map((b) => <li key={b}>{b}</li>)}</ul></section>
        <section id="usdg"><h2>The issuer of USDG has the last word</h2><p>{ISSUER_POWER}</p><p>A pause or a freeze only delays a withdrawal: the notes stay as they are and work again afterwards. A wipe takes the money for good. We tried all three with the real token on a copy of the chain.</p></section>
        <section id="powers"><h2>Who controls it</h2><ul>{POWERS.map((p) => <li key={p.who}><b>{p.who}.</b> {p.can}</li>)}</ul><p>{REPORTS}</p></section>
      </div>
    </div>
  );
}
