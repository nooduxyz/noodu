/* Results of our own test runs. Change a number only after a run that produced it. */
export const CHECKED = {
  date: "25 December 2026",
  runs: [
    ["Circuit tests (nargo)", "10 of 10 passed"],
    ["Contract tests (forge), including two invariants", "33 of 33 passed"],
    ["Contract tests on a copy of Robinhood Chain with the real USDG", "7 of 7 passed"],
    ["Library and server tests (Node)", "126 of 126 passed"],
    ["The whole app in Chrome on such a copy: deposit, send, files, two tabs at once, withdrawal, receipt, simulation, false lists, paused USDG", "69 of 69 checks passed"],
    ["The app with a pool that has used all its transactions", "9 of 9 checks passed"],
  ] as [string, string][],
};
export const ATTACKS: [string, string][] = [
  ["A forged proof, and 256 random changes to a true one", "refused"],
  ["Other public numbers than the proof was made for", "refused"],
  ["Spending a note twice, also with two different valid proofs", "refused"],
  ["The same nullifier written as a larger number", "refused"],
  ["A tree state the pool never had", "refused"],
  ["Amounts that overflow or create money", "refused"],
  ["Copying a waiting withdrawal to another wallet", "refused"],
  ["Calling back into the pool during a transfer", "refused"],
  ["A deposit into a pool whose USDG was wiped", "refused"],
  ["USDG paused, or the pool frozen, by the issuer", "withdrawals wait, then work"],
  ["A payment with an envelope the receiver cannot open", "the receipt brings it back"],
  ["Continuing one payout in two tabs", "everyone paid once"],
  ["A receiver copies our commitment to make a failed payout look finished", "not taken for ours"],
  ["A public RPC that hides or changes a transaction", "the page says incomplete"],
  ["A public RPC that shows our finished payout as somebody else's", "the page asks, nothing is sent"],
];
/** Chrome on the computer that builds this site (Apple silicon). A phone was not measured. */
export const PROVING: [string, string][] = [
  ["Deposit, send or withdrawal, 8 threads", "about 1.1 s"],
  ["Payout to 15 people, 8 threads", "about 1.0 s"],
  ["Payout to 15 people, one thread", "about 3.4 s"],
  ["Memory of the page while proving", "up to about 740 MB"],
];
