import { hasGithub, isAddress } from "@/config/brand";

/*
 * NooduPool on Robinhood Chain. After the owner deploys, fill in DEPLOYED (one place); every page, /api/proof and
 * llms.txt read it. Until then pages say "not deployed yet" and every button that would send a transaction is off.
 */
export const DEPLOYED = {
  pool: "0x7b88f8404c8ab7d5c44e681ba561081c21bc9753" as string,
  transferVerifier: "0x40b7dec3d91bc3a812b759bbef7e4bd6d089a315" as string,
  payoutVerifier: "0xba195e63a5476315d901341c00e3180fb699fa9f" as string,
  deployBlock: 146215747,
  deployTx: "0xdb6f7e1f51bea4a51a49c6f53ea94fe2c924ff3efa42b91a5947911fb5bc7421" as string,
};

/** Libraries of the pool and its verifiers, for the list of addresses on /evidence. */
export const LIBRARIES = {
  PoseidonT3: "0xe8d334faea75e1d4a7f15af0b08e15a26a70d2a7",
  RelationsLib: "0x5302c294023f337b9e5077b7ba3a5b3272efe2b8",
  ZKTranscriptLib: "0x7240e2996d36f36d05fa742f8d9aa52c5742e483",
} as const;

/**
 * USDG on Robinhood Chain, the only token of the pool. Not ours: an upgradeable token whose issuer can pause it, freeze an address or
 * wipe its balance. Read from the chain on 25 Dec 2026 (symbol, decimals, issuer roles).
 */
export const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168" as const;
export const POOL_TOKEN = { symbol: "USDG", name: "Global Dollar", decimals: 6 } as const;

/** Local end-to-end runs (anvil, RPC on 127.0.0.1) may point the site at their own deployment. Ignored on any other RPC. */
const LOCAL_RPC = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL ?? "");
const local = (LOCAL_RPC ? (process.env.NEXT_PUBLIC_NOODU_LOCAL ?? "") : "").split(",");
const pick = (i: number, live: string) => (isAddress(local[i] ?? "") ? local[i] : live).toLowerCase() as `0x${string}` | "";

export const POOL_ADDRESS = pick(0, DEPLOYED.pool);
export const TOKEN_ADDRESS = USDG.toLowerCase() as `0x${string}`;
export const TRANSFER_VERIFIER = pick(1, DEPLOYED.transferVerifier);
export const PAYOUT_VERIFIER = pick(2, DEPLOYED.payoutVerifier);
export const DEPLOY_BLOCK = isAddress(local[0] ?? "") ? Number(local[3]) || 0 : DEPLOYED.deployBlock;
export const poolLive = () => isAddress(POOL_ADDRESS);

/** Rules written into the contract. Nobody can change them; higher limits would need a new pool. */
export const RULES = { maxDeposit: 500_000_000n, maxHeld: 10_000_000_000n, maxGroups: Number(local[4]) || 65_536, perPayout: 15 } as const;
/** Rows one CSV may have. Fifteen people per transaction, so at most ten payout transactions. */
export const MAX_ROWS = 150;
/** Below this many deposits the site says that links are easy to guess. */
export const SMALL_CROWD = 100;

export function poolSentence(): string {
  return poolLive() ? `NooduPool is deployed on Robinhood Chain at ${POOL_ADDRESS}.` : "The contracts are written and tested but not deployed yet, so nothing can be deposited.";
}

/** Who can do what, exactly as the contract enforces it. */
export const POWERS: { who: string; can: string }[] = [
  { who: "Holder of a NOODU key", can: "Spends the notes that belong to that key, in any amount, at any time. Nobody else can, and nobody can undo it." },
  { who: "Anyone", can: "May submit a finished private transaction for someone else. It does exactly what the holder proved: a copied withdrawal still pays the account the holder chose." },
  { who: "NOODU team", can: `Nothing in the contract. There is no owner, no fee, no pause and no upgrade. The team runs this website. If the website is gone, the contract keeps working, but to make a proof you ${hasGithub ? "need the code from our public repository" : "would need our code, which is not public yet"}.` },
  { who: "The issuer of USDG", can: "Can pause USDG, freeze an address or wipe its balance, and change the token. That includes the address of the pool: while it is frozen nobody can withdraw, and after a wipe the money is gone." },
  { who: "The sequencer of the chain", can: "Orders transactions and could delay one. It cannot change what a proof says." },
];

/** Team transactions on Robinhood Chain, shown on /evidence once they exist. */
export const EVIDENCE_TXS: { hash: string; what: string }[] = [];
