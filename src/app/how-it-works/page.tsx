import Link from "next/link";
import { PageHead } from "@/components/site/PageHead";
import { BRAND } from "@/config/brand";
import { MAX_ROWS, RULES } from "@/config/contracts";
import { LIST_CHECK, LIST_GAP, NOT_REVIEWED, RETRY_RULE } from "@/lib/copy";
import { pageMeta } from "@/lib/seo";

const LEDE = "One pool, many notes, and a proof for every move. This is what happens between a deposit and a withdrawal.";
export const metadata = pageMeta({ path: "/how-it-works", title: `How a payout works | ${BRAND.name}`, description: LEDE });

export default function Page() {
  return (
    <div className="nd-page nd-container">
      <PageHead title="How a payout works" lede={LEDE} status />
      <div className="nd-prose" data-stagger>
        <section>
          <h2>A key instead of a login</h2>
          <p>Your browser makes a random key. One half spends your balance, the other half reads payments sent to you. The public parts together are your NOODU address, which starts with noodu1.</p>
          <p>The key is stored encrypted with your password. Before the page shows your address, you open the saved file once, so you know the backup works. The file finds every payment whose envelope the key can open. A payment you had to add from its receipt needs that receipt again in another browser.</p>
        </section>
        <section>
          <h2>Notes instead of balances</h2>
          <p>A deposit turns USDG into a note: an amount that belongs to a key. The contract stores only a fingerprint of the note, called a commitment, in a tree of hashes. Amount, owner and memo travel next to it in an envelope that only the receiver can open.</p>
        </section>
        <section>
          <h2>A proof instead of a signature</h2>
          <p>To pay, your browser proves four things without showing the numbers:</p>
          <ul>
            <li>The note you spend is somewhere in the tree.</li>
            <li>Its key is yours.</li>
            <li>What goes out equals what comes in, and no amount is out of range.</li>
            <li>A number called the nullifier belongs to this note. The contract accepts each nullifier once, so a note cannot be spent twice.</li>
          </ul>
          <p>The proof is tied to this chain, this pool, the action, the receiving wallet, the amount and the envelopes. Someone who copies a waiting withdrawal can only pay the wallet you chose.</p>
        </section>
        <section>
          <h2>A payout in one transaction</h2>
          <p>A payout creates 16 notes: up to {RULES.perPayout} for people and one for your change. Unused places are filled with empty notes that look the same. A file with {MAX_ROWS} rows therefore needs ten transactions, and you confirm each one in your wallet. If your balance is spread over many small notes, the page joins them first, which takes extra transactions.</p>
          <p>Each step is written to an encrypted record in your browser before the wallet opens. If something stops, the page looks on chain for the last transaction and continues with the next. Only one tab at a time can do that.</p>
          <p>{RETRY_RULE}</p>
        </section>
        <section>
          <h2>Finding your payments</h2>
          <p>Every browser loads the same public list of pool transactions and tries each envelope with its own key. Nobody is asked which payments are yours.</p>
          <p>{LIST_CHECK}</p>
          <p>{LIST_GAP}</p>
        </section>
        <section>
          <h2>What it is built with</h2>
          <ul>
            <li>Circuits in Noir 1.0.0-beta.22, a beta version. Proofs are UltraHonk with zero knowledge from Barretenberg (bb.js 5.3.0), with a public universal setup.</li>
            <li>Poseidon hashes over BN254. Envelopes use HPKE (RFC 9180) with X25519, HKDF-SHA-256 and AES-256-GCM.</li>
            <li>Contracts in Solidity 0.8.30 with OpenZeppelin 5.6.1.</li>
          </ul>
          <p>The building blocks are maintained libraries. The way they are put together is ours. {NOT_REVIEWED}</p>
          <p><Link className="nd-link" href="/evidence">See how it was tested</Link> or <Link className="nd-link" href="/developers">read what a program can call</Link>.</p>
        </section>
      </div>
    </div>
  );
}
