import Link from "next/link";
import { LegalPage, type Clause } from "@/components/legal/LegalPage";
import { BRAND, hasGithub } from "@/config/brand";
import { POOL_TOKEN, USDG, poolSentence } from "@/config/contracts";
import { CAPS, CONTACT, ISSUER_POWER, LOSSES, NO_SCREENING, NOT_REVIEWED, REPORTS, RETRY_RULE, STAGE_1, WITHOUT_SITE } from "@/lib/copy";
import { pageMeta } from "@/lib/seo";

const LEDE = "Plain rules for an early version: what this site is, what it is not, and which risks stay with you.";
export const metadata = pageMeta({ path: "/terms", title: `Terms | ${BRAND.name}`, description: LEDE });

const SECTIONS: Clause[] = [
  { id: "words", title: "Words used here", clauses: [
    `"Site" is this website. "Pool" is the NooduPool contract. "Key" is the secret your browser makes for you. "We" is the team that runs the site.`,
    `"${POOL_TOKEN.symbol}" is ${POOL_TOKEN.name}, a dollar token of another company at ${USDG} on Robinhood Chain.`,
  ] },
  { id: "stage", title: "What stage 1 is", clauses: [
    STAGE_1,
    poolSentence(),
    CAPS,
    "Deposit only what you can afford to lose completely, and only through the app. Tokens sent straight to the address of the pool cannot be brought back.",
  ] },
  { id: "who", title: "Who may use it", clauses: [
    "You are an adult where you live, and the law that applies to you allows you to use a tool like this.",
    "You do not deposit money from a crime, and you do not use the site to hide one, to get around sanctions, or to pay people you are not allowed to pay.",
    `${NO_SCREENING} That rule is yours to keep.`,
  ] },
  { id: "transactions", title: "Your transactions", clauses: [
    "You decide on every transaction and confirm it in your own wallet. We cannot sign, stop, reverse or speed one up.",
    RETRY_RULE,
    "Before you confirm a file, check its addresses and amounts. A payment to a wrong but valid address cannot be called back.",
  ] },
  { id: "keys", title: "Keys and backups", clauses: [
    "Your key is made in your browser and never sent to us. We cannot restore a lost key file or a forgotten password.",
    "Nobody from the team will ask for your key file, its password or a seed phrase.",
  ] },
  { id: "privacy-limits", title: "What cannot stay secret", clauses: [
    <>Deposits, withdrawals and the wallets that send transactions are public. The full list is on <Link className="nd-link" href="/limits">What stays public</Link>.</>,
    "With few users, a deposit and a withdrawal are easy to connect. Do not rely on NOODU to keep a fact secret that could harm somebody.",
  ] },
  { id: "software", title: "Software and names", clauses: [
    `${hasGithub ? "The code of the site and the contracts is under the MIT license." : "The code of the site and the contracts is written to be open under the MIT license. The public repository is not online yet."} Libraries inside it keep their own licenses.`,
    `The ${BRAND.name} name, logo and pictures belong to the project. They are not part of that license.`,
  ] },
  { id: "others", title: "Wallets, RPCs and explorer", clauses: [
    "Wallets, public RPCs and the explorer are run by other people under their own terms.",
    "Robinhood and the issuer of USDG have no part in this project and do not endorse it.",
    ISSUER_POWER,
    "We have no agreement with that issuer and no way to undo what it does.",
  ] },
  { id: "as-is", title: "No promises", clauses: [
    `The site and the contracts come as they are. ${NOT_REVIEWED}`,
    "The site may be slow, wrong or offline. A later version uses a new, empty pool. Your balance does not move there by itself: you withdraw it from the old one.",
  ] },
  { id: "risks", title: "Ways to lose a balance", clauses: [...LOSSES] },
  { id: "token", title: `The ${BRAND.symbol} token`, clauses: [
    "The app works without it. It gives no share, no income and no claim against the team.",
    <>The only correct address is the one on <Link className="nd-link" href="/token">the token page</Link>. While that page says TBA, there is none.</>,
  ] },
  { id: "contact", title: "Contact", clauses: [CONTACT, REPORTS] },
  { id: "changes", title: "Changes and the end of the site", clauses: [
    "We may change this text, and the date at the top changes with it. We may also close the site.",
    `Closing the site does not close the pool. It has no owner, and a holder of a key can still send a valid proof to it directly. ${WITHOUT_SITE}`,
  ] },
];

export default function Page() {
  return (
    <LegalPage
      title="Terms of use"
      date="25 December 2026"
      intro={[
        `These terms are for everyone who opens ${BRAND.domain} or uses the NOODU app. ${LEDE}`,
        "By using the site you accept them. If something here does not suit you, please do not use it.",
      ]}
      sections={SECTIONS}
    />
  );
}
