import { BRAND, hasGithub } from "@/config/brand";
import { MAX_ROWS, RULES, poolLive } from "@/config/contracts";

/** Where stage 1 stands. Follows DEPLOYED, so it never says more than is true. */
export const STAGE_1 = poolLive()
  ? "Stage 1 is a small pool on Robinhood Chain that takes real USDG."
  : "Stage 1 is a small pool for real USDG on Robinhood Chain. Its contracts are not deployed yet.";

/* Sentences that appear in more than one place (pages, llms.txt, /api/proof), so they cannot drift apart. */
export const STATUS_LINE = poolLive() ? "Early mainnet. Real USDG, small limits, no independent review yet." : "Contracts not deployed yet. Made for real USDG on Robinhood Chain.";

export const PUBLIC_FACTS = [
  { title: "Deposits", body: "Everyone sees which wallet deposited, how much and when." },
  { title: "Withdrawals", body: "Everyone sees which account received the money, how much and when, and which wallet sent the transaction. If you send it from a wallet that is already known as yours, the receiving account is linked to it." },
  { title: "The wallet that sends", body: "A private send or a payout is still a transaction. Everyone sees that it happened, when, and which wallet paid its gas. There is no relayer in stage 1." },
  { title: "Send or payout", body: "Everyone can tell a single send from a payout. A payout always carries 16 encrypted notes, so the number of people is hidden. Only the upper limit of 15 is known. A longer list needs several payouts, and their number shows roughly how long it is." },
] as const;

export const HIDDEN_FACTS = [
  { title: "Who was paid", body: "The addresses inside a send or a payout are not on chain in readable form." },
  { title: "How much each person got", body: "Amounts inside the pool are only in the encrypted notes. The proof shows that they add up." },
  { title: "Memos", body: "Encrypted to the receiver, like the amount." },
] as const;

export const LINK_WARNING =
  "With few users, a deposit and a withdrawal are easy to connect: the same amount, a short time between them, or simply nobody else around. NOODU hides the list of payments. It does not make anyone invisible.";

/** A payment whose envelope the key cannot open comes back from its receipt only. */
export const KEEP_RECEIPT = "The key file alone does not bring this payment back. If you change the browser or clear its data, you need this receipt as well.";

export const LOSSES = [
  "You lose the key file or its password. Nobody can restore them, and the balance stays in the pool for good.",
  "A payment to you had an envelope your key could not open, you added it from its receipt, and then you lose both this browser's data and the receipt. The key file alone does not find it.",
  "You pay a wrong NOODU address that happens to be valid. The payment cannot be called back.",
  "Someone gets both your key file and your password. They can spend everything the key owns.",
  "The circuits, the verifier, the contract or a library has a fault. Nobody can pause the pool or rescue money from it.",
  "The issuer of USDG freezes the pool or wipes its balance. While it is frozen nobody can withdraw. After a wipe there is nothing left to withdraw, and the contract takes no new deposits, so that nobody new pays for the loss.",
] as const;

/** What happens to a stopped payment. */
export const RETRY_RULE =
  "A stopped payment is offered again as the very same transaction, which the contract accepts once. If the chain shows that it is dead, or if that is not clear, the page sends nothing and asks you. A new payment for the same people needs your answer, and a second public RPC has to confirm that the first one is dead, which means that it cannot land any more. If none answers, the payment waits. The page never makes one by itself, because the list from a public RPC can be wrong and paying again could pay them twice.";

/** How a browser checks the list of transactions, and what that leaves open. */
export const LIST_CHECK =
  "Your browser reads the list from a public RPC, not from this site, and compares length, tree root and money held with the contract. That finds a missing, extra or changed payment commitment. The contract keeps no copy of the encrypted notes, so the browser also compares the whole list with the one of this site. If something does not fit, the page says that the list is incomplete and sends nothing.";
export const LIST_GAP =
  "Two cases stay open. If the RPC gives no list, this site's list is used and the page shows a warning, because encrypted notes in it could have been changed. And if the RPC and this site told the same lie, or this site sent you a changed page, you would not see it. The two are not fully independent, because this site reads its copy from public RPCs as well.";

/** Ways to be a nuisance that the contract cannot stop. They take nobody's money. */
export const BLOCKERS = [
  "Anyone can use up all 65,536 transactions of the pool with empty ones. At a gas price of 0.02 gwei that costs about 5 ETH. Payments and deposits then end for good, and only exits work: up to two whole notes at a time, without change. The withdraw page switches to exits by itself.",
  "One person with 10,000 USDG can fill the pool with twenty deposits. Nobody else can deposit until some of it is withdrawn. Withdrawals and payments inside the pool go on.",
  "A crowded pool opens slowly, because every browser reads the whole list of transactions. This site stops keeping its own copy at about 9,000 payouts, which cost about 0.7 ETH at the same gas price. After that, somebody whose network blocks the official RPC cannot withdraw through this site.",
] as const;
export const NOT_REVIEWED = "Experimental software. No independent review of the circuits or the contracts has been done yet.";
export const NO_SCREENING = "Stage 1 does not screen wallets. It must not be used for unlawful funds or by anyone under sanctions.";
/** Shown on the limits page, in the terms, in the questions and next to the deposit button. */
export const ISSUER_POWER = "USDG belongs to its issuer, not to us. The issuer can pause the token, freeze an address or wipe its balance, and the pool is an address like any other. If that happens to the pool, nobody can withdraw, and we cannot help.";
/** What a person accepts before the first deposit in a browser. */
export const RISKS = [
  "This is experimental. Nobody independent has reviewed the circuits or the contracts.",
  "A single fault in them can lose everything in the pool. Nobody can pause it or rescue the money.",
  "Without your key file and its password the balance is gone. Nobody can restore them.",
  "The issuer of USDG can freeze the pool or wipe it. Then nobody can withdraw.",
  "No wallet is screened. Do not deposit money from a crime, and do not use this to get around sanctions.",
  "Deposit only what you can afford to lose completely.",
] as const;
export const CAPS = `One deposit holds at most 500 USDG and the pool at most 10,000 USDG. When it is full, the next deposit has to wait until somebody withdraws. A withdrawal has no limit. Nobody can change these numbers. One transaction pays up to ${RULES.perPayout} people, one file up to ${MAX_ROWS} rows. A pool lasts for 65,536 transactions; after that only exits work.`;

/** The server learns no wallet address, but it learns when somebody visits. */
export const VISIT_TIMES = "The times of your visits could be matched with public transactions. Before each payment your browser asks this site for public data, so our server and the companies in front of it see an IP address a few seconds before a transaction appears on the chain. With few users, that is often enough to guess which wallet belongs to it.";

/* These three follow BRAND: they change by themselves once the repository or the X account exists. */
export const REPORTS = hasGithub
  ? "Found a weakness? Report it privately in the Security tab of our public repository, not in an open issue."
  : "The code of the site and the circuits is not public yet, and there is no private way to report a weakness yet. Both come with the public repository. If you find one before that, please do not publish how to use it.";
/** What a holder needs when this website is gone. */
export const WITHOUT_SITE = hasGithub ? "To make a proof without this site, you need the code from our public repository." : "To make a proof without this site, you would need our code, which is not public yet.";
export const CONTACT = hasGithub
  ? `Questions go ${BRAND.hasX ? `to ${BRAND.xHandle} on X, or ` : ""}to the public repository: ${BRAND.github}.`
  : BRAND.hasX
    ? `Questions go to ${BRAND.xHandle} on X.`
    : "There is no contact address yet. When there is one, it will be on this page.";

/** Why the explorer shows a strange file name at two of our libraries. */
export const LIBRARY_NOTE =
  "The explorer shows RelationsLib and ZKTranscriptLib with a file name from another project, because this generated code is the same in many projects. Our script verify-deployment compares both with our own code, and their full source is also inside our verified transfer verifier.";
