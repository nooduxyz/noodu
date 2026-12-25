import Link from "next/link";
import { LegalPage, type Clause } from "@/components/legal/LegalPage";
import { BRAND } from "@/config/brand";
import { CONTACT, VISIT_TIMES } from "@/lib/copy";
import { pageMeta } from "@/lib/seo";

const LEDE = "What this site learns about a visitor, what it never receives, and who else can see something.";
export const metadata = pageMeta({ path: "/privacy", title: `Privacy | ${BRAND.name}`, description: LEDE });

const SECTIONS: Clause[] = [
  { id: "short", title: "In short", clauses: [
    "There is no sign-up, no visitor statistics, no advertising and no tracking script. The site sets no cookies.",
    "The app does its work in your browser. Fonts, pictures and the prover come from this site, not from others.",
  ] },
  { id: "never", title: "What we never receive", clauses: [
    "Your key, your password, your key file and your CSV file.",
    "The people you pay, the amounts and the memos in readable form.",
    "Your wallet address. Reads that name a wallet, a note or a transaction go from your browser to a public RPC.",
  ] },
  { id: "server", title: "What our server sees", clauses: [
    "Your IP address and the pages and files you load, as every web server does. The companies that host the site and carry its traffic see the same.",
    VISIT_TIMES,
    "To limit how often one network may ask, the server counts requests. The counter carries a scrambled form of the address and expires after a short time.",
    "When something fails, the server writes the technical error to its log.",
  ] },
  { id: "browser", title: "What stays in your browser", clauses: [
    "Your key, encrypted with your password, and an encrypted record of each payment, so that a stopped one can go on.",
    "Which wallet you connected last, so the page can find it again.",
    "You can remove the key and the records on the account page. Clearing the site data in your browser removes everything. Before you do, keep your key file, and the receipt of every payment you added from one: the key file alone does not bring those back.",
  ] },
  { id: "chain", title: "What the chain shows", clauses: [
    "Deposits, withdrawals and the wallets that send transactions are public and stay public. Nobody can delete them, and we cannot either.",
    <>Which facts those are, and how they give links away: <Link className="nd-link" href="/limits">What stays public</Link>.</>,
  ] },
  { id: "others", title: "Who else sees something", clauses: [
    "A public RPC sees your IP address together with your wallet and your transactions, also before you confirm them.",
    "Your wallet follows its own privacy rules. This page talks to it directly, inside your browser.",
    "Links to the explorer or to other sites open pages that we do not run.",
  ] },
  { id: "receipts", title: "Receipts", clauses: [
    "A receipt shows one address, one amount and one memo to whoever holds the file. We do not get a copy.",
    "It also leads to the transaction of that payment. Everyone can see there which wallet sent it, and when. Whoever holds your receipt can find that wallet.",
    "The receipt page opens the file in your browser and compares it with the public list of the pool.",
  ] },
  { id: "changes", title: "Contact and changes", clauses: [
    CONTACT,
    "If the site starts to collect more than this, we change this page first, and the date at the top with it.",
  ] },
];

export default function Page() {
  return (
    <LegalPage
      title="Privacy"
      date="25 December 2026"
      intro={[LEDE, "It describes the code that runs here now. The app is an early version."]}
      sections={SECTIONS}
    />
  );
}
