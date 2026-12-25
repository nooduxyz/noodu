# NOODU

When a team pays people onchain, it publishes its pay list: every wage, grant and invoice next to a wallet address, readable for good. NOODU does it another way. A team deposits once into a pool, pays many people from a CSV file, and each of them withdraws. Who was paid and how much is not published. Every payment carries a zero-knowledge proof, made in the browser, that the numbers add up and that no note is spent twice.

Paid, not published.

## Read this before anything else

This repository is the whole code of NOODU. The site is open at https://noodu.xyz, and the project posts on X as [@nooduxyz](https://x.com/nooduxyz).

- **Stage 1 is an early, small mainnet version.** It is made for Robinhood Chain (chain id 4663) and holds real USDG: at most 500 in one deposit and 10,000 in the whole pool. Nobody can raise these numbers. Use only what you can afford to lose completely.
- **The contracts are on Robinhood Chain.** They were deployed on 25 December 2026, with small limits that nobody can raise: 500 USDG per deposit and 10,000 USDG in the pool. They have no owner, no pause and no upgrade, so a mistake in them cannot be repaired.
- **What is built:** the circuits, the `NooduPool` contract, and the app: make a key, deposit, send to one person, pay from a file, withdraw, give and check a receipt.
- **What everyone can see:** each deposit (wallet, amount, time), each withdrawal (receiving account, amount, time, and the wallet that sent it), that a private payment happened, when, and which wallet sent it.
- **What is not published:** who was paid inside the pool, how much each received, and the memo.
- **Links are often easy to guess.** With few users, a deposit and a withdrawal with the same amount or a close time give each other away. NOODU hides the list of payments. It does not make anyone invisible.
- **How a balance is lost for good:** the key file or its password is lost, a payment goes to a wrong but valid address, someone else gets both file and password, or the circuits, the verifiers, the contract or a library have a fault. Nobody can pause the pool or rescue money from it.
- **The issuer of USDG has the last word.** It can pause the token, freeze an address or wipe its balance, and the pool is an address like any other. While the pool is frozen nobody can withdraw. After a wipe the money is gone; the contract then refuses new deposits, so nobody new pays for the loss.
- **No wallet is screened.** The pool must not be used for unlawful funds or by anyone under sanctions.
- **The pool can be blocked.** Anyone can use up its 65,536 transactions with empty ones for about 5 ETH of gas at 0.02 gwei; after that only exits work, up to two whole notes at a time. One person with 10,000 USDG can fill it with twenty deposits, and nobody else can deposit until some of it is withdrawn. Neither takes anybody's money. A crowded pool also opens slowly, and the website stops keeping its own copy of the list at about 9,000 payouts.
- **A receipt leads to the payer.** It proves one payment, and it points at the public transaction, where everyone can see which wallet sent it.
- **No independent review** of the circuits or the contracts has been done. One fault can lose everything in the pool.
- **Planned, not built:** a view key, screening of wallets before a deposit, a relayer, higher limits in a new pool after outside review, and later vesting, other tokens and an SDK.

## Layout

| Path | What it is |
|---|---|
| `circuits/` | Noir circuits: `transfer` (one payment, deposit or withdrawal) and `payout` (up to 15 people), with a shared library. |
| `contracts/` | `NooduPool.sol`, the two generated verifiers, and Foundry tests with real proofs, some of them on a fork of the chain. |
| `src/app/` | Pages and API routes (Next.js App Router). |
| `src/components/` | Interface, wallet dialog and the dot-matrix drawings. |
| `src/config/` | Name, network, contract addresses, limits. |
| `src/lib/` | Payment engine, CSV reader and planner, receipts, RPC relay, rate limits. |
| `src/lib/zk/` | Keys, addresses, encrypted notes, the note tree, and proving in a browser worker. |
| `public/zk/` | Compiled circuits, verification keys, the prover and its public setup. The browser checks the sha256 of each. |
| `scripts/` | `verify-deployment`, the browser run, and the scripts that rebuild circuits and artifacts. |

## Run the tests

Node.js 24 or newer.

```
npm install
npm run typecheck
npm test
```

Contracts use [Foundry](https://book.getfoundry.sh/) and need `npm install` first, because the libraries come from npm:

```
cd contracts
bash setup.sh
forge test
```

The fork tests use the real USDG and are skipped unless you ask for them. Nothing is sent to the public network:

```
node scripts/rpc-relay.mjs 49411
cd contracts && FORK=true forge test --match-contract NooduFork --fork-url http://127.0.0.1:49411
```

Circuits use [Noir](https://noir-lang.org/) 1.0.0-beta.22: `cd circuits && nargo test`. To confirm that the files in `public/zk/` and the verifiers come from these circuits, run `node scripts/circuits.mjs --check`.

### What was checked for this snapshot

2026-12-25, after the six contracts were deployed. Next.js 16.5.3, solc 0.8.30, Noir 1.0.0-beta.22, bb.js 5.3.0:

- `npm test`: 126 passed. `forge test`: 33 passed, two of them invariants, and 7 more on a fork of Robinhood Chain with the real USDG, including a pause, a freeze and a wipe by its issuer. `nargo test`: 10 passed.
- The whole app in Chrome against a local copy of Robinhood Chain with the real USDG, 69 of 69 checks: deployment of the six contracts, a key whose backup must open first, a deposit, a single payment, a file with 17 rows in two transactions, a refusal in the wallet in the middle followed by a reload and a correct finish, the receiver finding both payments, a payment with a useless envelope that its receipt brings back, a withdrawal, a withdrawal while no public RPC gives the event list, a true and a changed receipt, the simulation, and USDG paused and the pool frozen by the issuer (the page says why, and the same withdrawal works afterwards). A second run of 9 checks looks at a pool that has used all its transactions: a deposit is refused, and three notes leave in two exits.
- The same run continues one payout in two tabs (everyone is paid once), offers the same file again (a warning and a second tick), and lets a receiver copy a commitment of a payout that never landed (the app does not take it for finished). It also puts a lying RPC, a lying site and an RPC with a small log limit in front of the page: the balance stays right, or the page says that the list is incomplete.
- The app never replaces a payment by itself. It offers the same transaction again, which the contract accepts once. If the list from the chain says that this can no longer work, or is not clear, the payment stops with a question that survives a reload and shows in every tab. Only "Pay this part again", after a box that is never ticked beforehand, makes a new one, and only while two sources agree, before the proof and again right after it, that no earlier payment of that part can still land: the list shows that another transaction spent one of its notes, and a public RPC other than the one that supplied it shows the same transaction and reads the note as spent from the contract. Without that second answer the part waits, also when no other public RPC answers. The same transaction can be offered again meanwhile. "Do not pay again" closes that part. The run covers a public RPC that shows our finished payout as somebody else's (nothing is sent, and the payout is found once the RPC is honest), a list that calls an open payment dead (nothing new is made while the contract says otherwise, or no second RPC confirms it), a note spent on another device (paid once after the answer), and a closed part (nothing is sent). An RPC that adds a false transaction to a receipt does not change the list.
- What this leaves open: a person who confirms without checking can still pay twice, and so can someone who discards the record and pays the same people again.
- In that run, forged proofs, a second use of each transaction, and a withdrawal copied to another wallet were all refused by the contract. None of 1,635 requests carried a password, private address, memo, file or key.
- Time to make a proof in Chrome on a desktop computer (Apple silicon, 8 threads): about 1.1 s for a deposit, about 1.0 s for a payout to 15 people. With one thread the payout took about 3.4 s. The page used up to about 740 MB of memory.

- `npm run verify-deployment` against Robinhood Chain: every check passed for the six contracts in `contracts/deployed.json`.
- The simulation on `/payout`, in Chrome against Robinhood Chain itself: the live payout verifier accepts a proof made in the browser and refuses it with one digit changed. The live pool refuses the payout as it is, because it holds no such balance, and accepts it when one storage value is pretended for that one question. With no RPC in reach the page says "no answer".

The six deployments are the only transactions made on the public network so far. Not run there: a deposit, a payment or a withdrawal. Not tested at all: a real phone, a real wallet, and the Docker image.

## Look at the site

```
npm install
npm run build
npm start
```

Open http://localhost:7620. It works with no configuration. `/payout` has a simulation of a whole payout with an example file and a balance that does not exist, `/evidence` makes and checks a proof in your browser without a wallet, `/developers` lists the calls of the contract and the JSON answers of the site, and `/token-list` shows what the pool accepts.

## Contracts

| Contract | Address on Robinhood Chain |
|---|---|
| PoseidonT3 | [`0xe8d334faea75e1d4a7f15af0b08e15a26a70d2a7`](https://robinhoodchain.blockscout.com/address/0xe8d334faea75e1d4a7f15af0b08e15a26a70d2a7) |
| RelationsLib | [`0x5302c294023f337b9e5077b7ba3a5b3272efe2b8`](https://robinhoodchain.blockscout.com/address/0x5302c294023f337b9e5077b7ba3a5b3272efe2b8) |
| ZKTranscriptLib | [`0x7240e2996d36f36d05fa742f8d9aa52c5742e483`](https://robinhoodchain.blockscout.com/address/0x7240e2996d36f36d05fa742f8d9aa52c5742e483) |
| NooduTransferVerifier | [`0x40b7dec3d91bc3a812b759bbef7e4bd6d089a315`](https://robinhoodchain.blockscout.com/address/0x40b7dec3d91bc3a812b759bbef7e4bd6d089a315) |
| NooduPayoutVerifier | [`0xba195e63a5476315d901341c00e3180fb699fa9f`](https://robinhoodchain.blockscout.com/address/0xba195e63a5476315d901341c00e3180fb699fa9f) |
| NooduPool | [`0x7b88f8404c8ab7d5c44e681ba561081c21bc9753`](https://robinhoodchain.blockscout.com/address/0x7b88f8404c8ab7d5c44e681ba561081c21bc9753) |

- Five functions move money: `deposit`, `send`, `payout`, `withdraw`, and `exit` once the pool has used all its transactions. Each takes a proof, its public numbers and the encrypted notes.
- A note is stored as a hash in a tree. Spending it publishes a nullifier, and each nullifier is accepted once.
- The proof is bound to the chain, the pool, the action, the receiving account, the amount and the encrypted notes. Someone who copies a waiting withdrawal can only pay the account its owner chose.
- Limits in the contract: 500 USDG per deposit, 10,000 held in total, 65,536 transactions in the life of a pool. After that only exits work. Withdrawals have no limit. Nobody can change these numbers.
- A deposit is refused while the pool holds less USDG than its notes are worth.
- The token is USDG at `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168`. It is not ours.
- A payout always carries 16 encrypted notes, so the number of people is not shown, only that it is at most 15. A file may have 150 rows, which makes ten transactions.

The explorer shows RelationsLib and ZKTranscriptLib with a file name from another project, because this generated code is the same in many projects. `npm run verify-deployment` compares both with this repository, and their full source is also inside our verified NooduTransferVerifier.

There is no owner, no fee, no pause and no upgrade. The team that runs the website has no power over the pool.

Gas on a local copy of the chain: all six deployments 17,164,434; the first deposit 3,827,161; send 3,438,935; payout 3,855,898; withdrawal 3,491,301. The real chain adds a small part for its data.

## Verify a deployment

```
npm run verify-deployment
```

It reads `contracts/deployed.json`, the six contracts this site uses. For your own deployment, add the name of your file: `npm run verify-deployment -- <file.json>`. The file lists the contracts as `{ "NooduPool": { "address": "0x…", "tx": "0x…" }, … }`. The script checks the chain id, that each creation transaction carries the code of this repository with the listed library addresses, that the deployed code is what that input produces, and that the pool uses USDG, the listed verifiers and the limits above.

## Add the network to your wallet

| Field | Value |
|---|---|
| Network | Robinhood Chain |
| Chain ID | 4663 |
| Currency | ETH |
| RPC | https://rpc.mainnet.chain.robinhood.com |
| Explorer | https://robinhoodchain.blockscout.com |

The site offers to add it when you connect.

## Data sources and limits

- The list of pool transactions comes from the contract's events. Every browser reads the same list from a public RPC and looks for its own notes, so nobody is asked which payments are yours. It compares length, tree root and money held with the contract, which finds a missing, extra or changed commitment. The contract does not keep the encrypted notes, so the browser also compares a digest of the whole list with this site's own copy. When something does not fit, the page says "Incomplete" and sends nothing.
- What stays open: when the RPC gives no list, the page uses the copy of this site and shows a warning, because encrypted notes in it could have been changed. If the RPC and the site told the same lie, or the site served a changed page, a visitor would not see it.
- Three public RPCs of different operators are used: the official one, publicnode.com and drpc.org. All three answer calls and receipts. Only the official one gives the event list; it refuses a search with more than 10,000 results or 10,000,000 blocks, so the reader cuts the range in half until it passes and goes on from the last finished block. Where the official one cannot be reached, the page uses this site's copy of the list.
- A sender can put anything into the encrypted envelope of a payment. If the receiver's key cannot open it, the receipt file is enough: open it on `/receipt` with the key, and the payment is added to the balance in that browser.
- Reads that name a wallet or a transaction go from the browser to a public RPC, not to this site's server. That RPC sees the IP address together with the wallet, and a transaction before it is confirmed. The hosting sees an IP address.
- The key and the records of unfinished payouts are stored encrypted in the browser. Clearing site data removes them. The key file brings back the key and every payment whose envelope it opens; it does not bring back payment records, or a payment that was added from a receipt, which needs that receipt again. Before the key is removed, the page names such payments, offers their receipts and asks for a separate confirmation. A payout runs in one tab at a time (Web Locks). A browser without that function cannot send.
- The sender knows everyone it paid.

## Token

$NOODU is the NOODU token on Robinhood Chain. Its only address is [`0xc08b379a853730040a8D123CEcF6Bd9084B7741A`](https://robinhoodchain.blockscout.com/token/0xc08b379a853730040a8D123CEcF6Bd9084B7741A), also shown on https://noodu.xyz/token. Nothing in the app needs it, and it has no promised value. Token features (Concept, not built): a lower fee for payouts if a later stage has a fee, larger files in one go, and extra features for teams. Withdrawals will never depend on holding a token.

## Deploy your own

1. Build with the included `Dockerfile` (port 7620, health check `/api/health`) or any Next.js host. The site needs its `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy` headers, or the prover runs with one thread.
2. Environment variables. None is needed to start. Behind a proxy set the client address variables, or all visitors share one request limit:

| Variable | What it is for | Format |
|---|---|---|
| `ROBINHOOD_RPC_URL`, `NEXT_PUBLIC_ROBINHOOD_RPC_URL` | server and browser reads of Robinhood Chain. The first is recommended: one that serves wide log searches keeps the event list of the site complete when the official RPC cannot be reached | https URL, no secret in the second |
| `KV_REDIS_URL` or `REDIS_URL` | shared store for rate limits | `redis://` or `rediss://` |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | the same over REST | URL and token |
| `STORE_KEY_PREFIX` | key prefix in a shared store | text |
| `TRUST_PROXY_HEADERS`, `TRUSTED_PROXY_HOPS` | client address behind a proxy: believe `X-Forwarded-For`, and which entry from the right (default 1) | `1`, a number |
| `CLIENT_IP_HEADER` | a header to read instead; only when a proxy overwrites it and nobody can reach the server around that proxy | header name |

3. Deploy the six contracts in the order of the table above. `creationInput` in `src/lib/deploy.ts` builds the data of each creation transaction from `src/lib/contracts/creation.json` and the addresses before it. This is the real network, and nothing can be undone. Put the addresses in a file like `contracts/deployed.json`, and in `DEPLOYED` and `LIBRARIES` in `src/config/contracts.ts` and run `verify-deployment`.

## Contributing

GitHub runs the type check, the linter, `npm test` and `forge test` on every push. Fork the repository, branch from `main`, and run `npm run typecheck`, `npm test`, `npm run build` and `forge test` before opening a pull request. For a bug, open an issue with minimal steps. Questions can also go to [@nooduxyz](https://x.com/nooduxyz) on X, but not key files or passwords. Keep private keys, key files and environment values out of issues.

## Security

Please do not open a public issue for a suspected vulnerability. Open the **Security** tab of this repository and choose **Report a vulnerability**. In scope: the circuits, the contracts, the key and note code, and the API routes. There is no bug bounty.

## Notices and license

The code is released under the [MIT License](LICENSE). The two verifiers in `contracts/src/verifiers/` are generated by Barretenberg and keep their Apache 2.0 notice (Aztec). `public/zk/` contains the Barretenberg prover and points of the public Aztec setup. Hanken Grotesk is self-hosted under the SIL Open Font License 1.1 (text in `src/fonts/`). Wallet logos belong to their projects. Robinhood, Paxos and Aztec are not affiliated with NOODU. The NOODU name, logo and pictures belong to the project and are not licensed for reuse as a brand.
