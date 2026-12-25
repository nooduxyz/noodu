import Link from "next/link";
import { DotArt } from "@/components/dots/DotArt";
import { CloudField } from "@/components/dots/Fields";
import { DotIcon, DotRing, DotTick, type IconName } from "@/components/dots/Icon";
import { Knot } from "@/components/dots/Knot";
import { Streaks } from "@/components/dots/Streaks";
import { Faq } from "@/components/home/Faq";
import { HeroCard, HeroTitle } from "@/components/home/HeroCard";
import { Manifesto } from "@/components/home/Manifesto";
import { ArrowDown } from "@/components/site/Icons";
import { BRAND } from "@/config/brand";
import { ASSETS } from "@/config/assets";
import { MAX_ROWS, RULES, poolLive } from "@/config/contracts";
import { LINK_WARNING, STAGE_1 } from "@/lib/copy";
import { HOME_DESCRIPTION, HOME_TITLE, pageMeta } from "@/lib/seo";

export const metadata = pageMeta({ path: "/", title: HOME_TITLE, description: HOME_DESCRIPTION });

const WHY = [
  "Being paid should not mean being published.",
  "Away from the chain, a salary stays between two parties. Onchain, every wage sits beside a wallet address that anyone can look up.",
  "A team has to be able to settle wages, grants and invoices without handing its pay list to competitors, and the people on that list deserve a say in who reads what they earned.",
  "NOODU is our first small version of a payday that works that way.",
];

/* In reading order. "order" is the place on a wide screen, where the first card of each row stands at the outer edge. */
const CARDS: { art: "receipt" | "file" | "withdraw" | "deposit"; order: number; wide: boolean; copyFirst: boolean; title: string; text: string }[] = [
  { art: "file", order: 1, wide: true, copyFirst: true, title: "Load the pay list", text: `Drop in a CSV with addresses and amounts. One transaction pays up to ${RULES.perPayout} people, one file up to ${MAX_ROWS} rows. Who got what travels encrypted.` },
  { art: "deposit", order: 0, wide: false, copyFirst: false, title: "A balance in sealed notes", text: "Move USDG into the pool in one public deposit. From then on your balance is a set of encrypted notes that only your key opens." },
  { art: "receipt", order: 3, wide: false, copyFirst: true, title: "Prove one payment", text: "Give somebody a receipt for a single payment. They can check it against the chain. The file says nothing about the others, but it leads to the wallet that paid." },
  { art: "withdraw", order: 2, wide: true, copyFirst: false, title: "Take it to a wallet", text: "Everyone who was paid takes the money out in one go or in parts. This step is public: account, amount, time and the wallet that sends it." },
];

const CHECKS: { line: string; title: string; text: string; planned?: boolean }[] = [
  { line: "Checks for each wallet.", title: "Wallet checks", text: "Stage 1 screens no wallets, so it must not be used for unlawful funds. Screening before a deposit is planned.", planned: true },
  { line: "A key for every payee.", title: "Payee keys", text: "A private payment goes to a NOODU address only. The person you pay makes one in the browser first." },
  { line: "Receipts, not reports.", title: "Single receipts", text: "You choose the payment, you choose who gets the file. A view key for a whole history is planned." },
  { line: "No owner, no admin.", title: "Your key only", text: "Your key stays in your browser. The contract has no owner who could freeze a balance, or rescue one. The issuer of USDG can freeze the whole pool." },
];

const BUILD: { icon: IconName; title: string; text: string }[] = [
  { icon: "shield", title: "Payments without a list", text: "A proof shows that the sums add up. Receivers, amounts and memos travel in encrypted notes." },
  { icon: "owner", title: "Nobody to ask", text: "The contract has no owner, fee or pause. It cannot turn your program away, and we cannot undo its mistakes." },
  { icon: "limits", title: "One pool, hard limits", text: "USDG only, 500 per deposit and 10,000 in the pool. The limits are written into the contract." },
  { icon: "code", title: "An SDK, not yet", text: "The contract and the JSON answers are all there is to build on. A packaged SDK is planned for stage 3." },
];

const USES: { icon: IconName; title: string; text: string }[] = [
  { icon: "people", title: "Payroll", text: "Pay contributors every month without writing the wage list on the chain, one readable line each." },
  { icon: "globe", title: "Remote teams", text: "Pay people in several countries from one file. Addresses, amounts and memos travel encrypted." },
  { icon: "gift", title: "Grants", text: "Pay out a round. The deposit shows its size. The split is encrypted; what a grantee withdraws is public." },
  { icon: "contract", title: "Advisers", text: "Settle with an adviser or a partner. The payment names nobody; a withdrawal does show a wallet." },
  { icon: "bounty", title: "Bounties", text: "Reward a report without writing the finder and the amount into a readable payment." },
  { icon: "token", title: "Project funds", text: "Fund the pool with one public deposit, and make the single payments behind it without readable amounts." },
  { icon: "team", title: "Working groups", text: "Members see the total that left the treasury. The payments to each group are encrypted until money comes out." },
  { icon: "receipt", title: "Suppliers", text: "Settle invoices without a readable list of your rates, each with a receipt of its own." },
];

const FAQ: { q: string; a: string; links: [string, string][] }[] = [
  { q: "What does NOODU do?", a: "It makes private payouts for onchain teams. A team deposits USDG into a pool, pays people inside it from a CSV file, and each of them withdraws. Who was paid, and how much, is not published.", links: [["Roadmap", "/roadmap"]] },
  { q: "What happens on a payday?", a: "You load a file or enter one person, your browser proves that the sums add up, and your wallet confirms. If a payment stops halfway, the app offers the same transaction again and never makes a new one without asking you.", links: [["How a payout works", "/how-it-works"], ["Try it without a wallet", "/payout#try"], ["Test results", "/evidence"]] },
  { q: "What can outsiders read?", a: "Every deposit and withdrawal, with wallet, amount and time, and which wallet sent a private payment. They cannot read the receiver, the amount or the memo of a payment inside the pool. Your CSV file is read in your browser; this site never receives it.", links: [["What stays public", "/limits"]] },
  { q: "Where is my balance kept?", a: "In encrypted notes on the chain, which your browser opens with your key and adds up. Whoever paid you knows that one payment, and a public RPC sees your IP address together with your wallet.", links: [["What stays public", "/limits#link"]] },
  { q: "What should I bring to start?", a: "A browser wallet with USDG and a little ETH on Robinhood Chain, and a NOODU key, which the account page makes for you. The address of that key starts with noodu1, and that is what you give to the people who pay you.", links: [["Your account", "/account"]] },
  { q: "What do people on my list have to do?", a: "Each of them makes a key and sends you a noodu1 address, because a normal wallet address in the CSV file is refused. You can also withdraw straight to somebody's wallet, but everybody can see that payment.", links: [["Pay a team", "/payout"], ["Withdraw", "/withdraw"]] },
  { q: "How does the money get out again?", a: "Withdraw it to any wallet, all at once or in parts. The receiving account, the amount, the time and the wallet that sends the withdrawal are public. Send it from a wallet that is known to be yours, and the two are linked.", links: [["Withdraw", "/withdraw"], ["Check a receipt", "/receipt"]] },
  { q: "Could somebody still work out who I am?", a: `Yes. ${LINK_WARNING}`, links: [["What stays public", "/limits#link"]] },
  { q: "Is there anyone who can stop or take my money?", a: "Nobody through our contract: it has no owner, no fee, no pause and no upgrade. The issuer of USDG can, because it may pause the token, freeze the pool or wipe its balance. Then nobody can withdraw. Whoever has your key file and its password can spend the balance too.", links: [["Who controls it", "/limits#powers"], ["USDG", "/limits#usdg"], ["Terms", "/terms"]] },
  { q: "Is this real money?", a: `Yes. ${STAGE_1} Nobody independent has reviewed the code, and a fault could lose everything in the pool. That is why one deposit holds at most 500 USDG and the pool 10,000. Use only what you can afford to lose.`, links: [["Accepted token", "/token-list"], ["Roadmap", "/roadmap"]] },
  { q: "What will a payout cost me?", a: `Stage 1 has no NOODU fee. Every transaction costs gas, which your own wallet pays in ETH, because no relayer sends it for you. The app does not need the ${BRAND.symbol} token.`, links: [[`${BRAND.symbol} token`, "/token"]] },
  { q: "And if my key file is gone?", a: "Then the balance is gone for good, and we cannot help. That is why the app lets you use a key only after you have opened its backup file once.", links: [["Ways to lose a balance", "/limits#losses"]] },
];

export default function Home() {
  return (
    <>
      <div className="nd-story">
        <Knot />
        <section className="nd-hero nd-container">
          <HeroTitle />
          <HeroCard />
          <Link href="#why" className="nd-more">Why private pay <span><ArrowDown size={12} /></span></Link>
        </section>
        <div id="why"><Manifesto paragraphs={WHY} /></div>
      </div>

      <section className="nd-bento">
        <div className="nd-container">
          <div className="nd-bentohead mx-auto max-w-[768px] text-center" data-reveal>
            <h2 className="nd-h2">Run payday from one private balance, with the list in your own hands.</h2>
            <p className="nd-sub mx-auto mt-4 max-w-[700px]">{poolLive() ? "Put USDG in once, in public. Paying, proving and cashing out follow in this app, on Robinhood Chain." : "Each step below already runs in our own tests on a copy of Robinhood Chain. The contracts are not deployed yet."}</p>
            <Link href="/payout#try" className="nd-link mt-4 inline-block" data-testid="try-link">Try a payout without a wallet</Link>
          </div>
          <div className="nd-bentogrid" data-stagger>
            {CARDS.map((c) => {
              const copy = <div className="copy" key="copy"><h3>{c.title}</h3><p>{c.text}</p></div>;
              const art = <div className="art" key="art"><DotArt scene={c.art} still={ASSETS[c.art]} /></div>;
              return (
                <article className="nd-cell" key={c.title} style={{ gridColumn: `span ${c.wide ? 2 : 1}`, "--order": c.order } as React.CSSProperties}>
                  <Streaks />
                  {c.copyFirst ? [copy, art] : [art, copy]}
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="nd-checks">
        <div className="nd-container">
          <div className="nd-checkgrid">
            <div data-reveal>
              <h2>{CHECKS.map((c) => <span key={c.line}>{c.planned ? <DotRing /> : <DotTick />}{c.line}</span>)}</h2>
              <p className="mt-8 max-w-[480px] leading-6 text-[#4d5455]">The rules around a private payment: three that are built, and one, with the open ring, that is planned. Until then the limits stay small.</p>
              <ol className="nd-details">
                {CHECKS.map((c, i) => <li key={c.title}><span>0{i + 1}</span><h3>{c.title}</h3><p>{c.text}</p></li>)}
              </ol>
            </div>
            <div className="relative h-[560px] max-[820px]:h-[340px]"><DotArt scene="key" still={ASSETS.key} /></div>
          </div>
        </div>
      </section>

      <section className="nd-build nd-dark" data-dark>
        <div>
          <div className="nd-container">
            <div className="nd-buildtop" data-reveal>
              <Link href="/developers" className="nd-btn-line pill justify-self-start">Contract calls</Link>
              <div>
                <h2>Call the pool from your own code</h2>
                <p>The contract takes any program that brings a valid proof. {STAGE_1} Nobody independent has reviewed the code so far.</p>
              </div>
            </div>
            <ul className="nd-four" data-stagger>
              {BUILD.map((f) => <li key={f.title}><span className="text-ice"><DotIcon name={f.icon} size={32} /></span><h3>{f.title}</h3><p>{f.text}</p></li>)}
            </ul>
          </div>
        </div>
      </section>

      <section className="nd-uses nd-dark" data-dark>
        <Streaks rgb="255 255 255" rest={0.07} strong={0.2} gap={19} />
        <div className="nd-container">
          <div className="ml-auto max-w-[1168px]" data-reveal>
            <h2>Who would pay this way? <span>{poolLive() ? "Eight cases, each with small amounts for now." : "Eight cases for the day the pool opens, with small amounts."}</span></h2>
            <p className="mt-4 max-w-[640px] text-[17px] leading-[26px] text-[#c3cbe0]">Withdrawals are public. A payment stays hidden only until its amount comes out, and with few users the link is easy to guess.</p>
            <Link href="/how-it-works" className="nd-btn-line pill mt-6 max-[820px]:w-full">How a payout works</Link>
          </div>
          <div className="nd-usegrid" data-stagger tabIndex={0} role="group" aria-label="Uses">
            {USES.map((u) => <article className="nd-use" key={u.title}><span className="text-ice"><DotIcon name={u.icon} size={32} glint /></span><h3>{u.title}</h3><p>{u.text}</p></article>)}
          </div>
        </div>
      </section>

      <section className="nd-cta" data-dark>
        <CloudField />
        <div className="nd-container">
          <Link href="/account" className="nd-btn white pill">Make your key</Link>
          <h2>{["Pay a whole team", "without publishing the list."].map((l) => [<span key={l}>{l}</span>, " "])}</h2>
        </div>
      </section>

      <section className="nd-faq nd-container" id="faq">
        <h2 className="nd-h2 text-center max-[820px]:text-left" data-reveal>Questions people ask first</h2>
        <Faq items={FAQ} />
      </section>
    </>
  );
}
