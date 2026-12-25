// End-to-end run in a real Chrome against a local copy (fork) of Robinhood Chain with the real USDG. Nothing is sent to a public network.
//   1. node scripts/rpc-relay.mjs 7624, then anvil --port 7621 --chain-id 4663 --gas-limit 32000000 --fork-url http://127.0.0.1:7624
//   2. site built and started on :7620 with, in the process environment only,
//        NEXT_PUBLIC_ROBINHOOD_RPC_URL=http://127.0.0.1:7621 ROBINHOOD_RPC_URL=http://127.0.0.1:7621
//        NEXT_PUBLIC_NOODU_LOCAL=$(npx tsx scripts/e2e-browser.mts --addresses)   (addresses and the block to read from)
//      A second, short run looks at a pool that has used all its transactions: add --exit to both commands (own build, own anvil).
//   3. PLAYWRIGHT_PATH=/path/to/playwright npx tsx scripts/e2e-browser.mts <dir for downloads and pictures>
// The wallet is a stand-in that announces itself like an installed one (EIP-6963) and sends from an account that anvil impersonates. Before each pool
// transaction leaves, the run also tries it with one digit of the proof changed; after it lands, it tries it a second time.
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { decodeErrorResult, decodeFunctionData, encodeAbiParameters, encodeFunctionData, getContractAddress, keccak256, parseAbi, toFunctionSelector, toHex, type Abi } from "viem";
import { USDG } from "../src/config/contracts";
import creation from "../src/lib/contracts/creation.json";
import { creationInput, type Creation } from "../src/lib/deploy";
import { POOL_ABI, TOKEN_ABI, TRANSACTION_TOPIC } from "../src/lib/pool";
import { ALL_ERRORS } from "../src/lib/client";
import { decodeTransaction, envelopeAt, type PoolEvent } from "../src/lib/pool";
import { openBox, readBox } from "../src/lib/vault";
import { hex32 } from "../src/lib/zk/field";
import { nullifierOf } from "../src/lib/zk/hash";
import { keysFrom, newSeed, type Keys } from "../src/lib/zk/keys";
import { nodeProver } from "../src/lib/zk/node";
import { open } from "../src/lib/zk/note";
import { makeReceipt } from "../src/lib/receipt";
import { build, contextOf, type OwnedNote } from "../src/lib/zk/transaction";
import { NoteTree } from "../src/lib/zk/tree";

const WALLET = "0x0000000000000000000000000000000000e2e001" as const; // never used on the public chain, so its first contract addresses are known
const at = (nonce: bigint) => getContractAddress({ from: WALLET, nonce }).toLowerCase();
// Deployment order: three libraries, two verifiers, the pool.
const POOL = at(5n);
const TOKEN = USDG;
const HOLDER = "0x9D53d5E3bd5E8d4Cbfa6DB1ca238AEA02E651010"; // a lending market holding USDG
/** In the --exit run a pool lasts for three transactions instead of 65,536: in the site's build and in the code on the local chain. */
const EXIT = process.argv.includes("--exit");
const SMALL = 3;
if (process.argv.includes("--addresses")) {
  const { rpc } = await import("./rhrpc.mjs");
  console.log([POOL, at(3n), at(4n), Number(BigInt((await rpc("eth_blockNumber")) as string)), ...(EXIT ? [SMALL] : [])].join(","));
  process.exit(0);
}
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const DIR = process.argv[2] ?? "e2e";
mkdirSync(DIR, { recursive: true });
const BASE = process.env.E2E_BASE ?? "http://localhost:7620";
const ANVIL = "http://127.0.0.1:7621";
/** The same chain under its other name. The page takes it for a second public RPC. */
const SECOND = "http://localhost:7621";
const PASSWORD = "seven quiet harbours";
const MEMO = "Memo-only-for-the-receiver";
const USD = 1_000_000n;

let failed = 0;
let passed = 0;
const ok = (name: string, cond: unknown, detail = "") => {
  if (cond) passed++;
  else failed++;
  console.log(cond ? "PASS" : "FAIL", name, detail);
};
const raw = (method: string, params: unknown[] = []) => fetch(ANVIL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((r) => r.json());
const rpc = async (method: string, params: unknown[] = []) => {
  const j = await raw(method, params);
  if (j.error) throw new Error(`${method}: ${j.error.message}`);
  return j.result;
};
const view = async (to: string, abi: Abi, fn: string, args: unknown[] = []) => BigInt(await rpc("eth_call", [{ to, data: encodeFunctionData({ abi, functionName: fn, args } as never) }, "latest"]));
const refusal = async (tx: { data: string }) => {
  const j = await raw("eth_call", [{ from: WALLET, to: POOL, data: tx.data }, "latest"]);
  if (!j.error) return "accepted";
  const data = typeof j.error.data === "string" ? j.error.data : j.error.data?.data;
  try {
    return decodeErrorResult({ abi: ALL_ERRORS, data }).errorName;
  } catch {
    return `refused (${j.error.message.slice(0, 60)})`;
  }
};

/** The verifier names what did not hold; the pool itself would say BadProof. */
const PROOF = /^(BadProof|SumcheckFailed|ShpleminiFailed|ConsistencyCheckFailed)$/;

type Call = { functionName: string; args: [{ proof: string }, bigint?, string?] };
const seen: { fn: string; forged: string; redirected?: string; again: string; gas: number }[] = [];
let refuseNext = false;
/** The wallet shows an error after the data has left it, as a wallet does whose own RPC is down. */
let loseNext = false;
let lost = "";
/** What the stand-in wallet does with a transaction. */
async function sendTx(tx: { to?: string; data: string }) {
  if (refuseNext) {
    refuseNext = false;
    return { code: 4001, message: "User rejected the request." };
  }
  if (loseNext) {
    loseNext = false;
    lost = tx.data;
    return { code: -32603, message: "Internal error: failed to broadcast" };
  }
  const isPool = tx.to?.toLowerCase() === POOL;
  let row: (typeof seen)[number] | null = null;
  if (isPool) {
    const call = decodeFunctionData({ abi: POOL_ABI, data: tx.data as `0x${string}` }) as unknown as Call;
    const again = (args: unknown[]) => encodeFunctionData({ abi: POOL_ABI, functionName: call.functionName, args } as never);
    const p = call.args[0].proof;
    const k = 2 + 64 * 40 + 12;
    const forged = p.slice(0, k) + (p[k] === "0" ? "1" : "0") + p.slice(k + 1);
    row = { fn: call.functionName, forged: await refusal({ data: again([{ ...call.args[0], proof: forged }, ...call.args.slice(1)]) }), again: "", gas: 0 };
    if (call.functionName === "withdraw") row.redirected = await refusal({ data: again([call.args[0], call.args[1], "0x000000000000000000000000000000000000bEEF"]) });
  }
  const j = await raw("eth_sendTransaction", [{ ...tx, from: WALLET }]);
  if (j.error) return { code: j.error.code, message: j.error.message };
  let r = await rpc("eth_getTransactionReceipt", [j.result]);
  for (let i = 0; !r && i < 100; i++) {
    await new Promise((x) => setTimeout(x, 100));
    r = await rpc("eth_getTransactionReceipt", [j.result]);
  }
  gasOf[tx.to ? "" : `deploy ${++deploys}`] = Number(BigInt(r.gasUsed));
  if (row) {
    row.again = await refusal(tx);
    row.gas = Number(BigInt(r.gasUsed));
    seen.push(row);
  }
  return { hash: j.result };
}
const gasOf: Record<string, number> = {};
let deploys = 0;

const wallet = `(() => {
  const acct = ${JSON.stringify(WALLET)}; let chain = localStorage.getItem("e2e-chain") || "0x1"; const listeners = {};
  const emit = (ev, v) => (listeners[ev] || []).forEach((f) => f(v));
  const mm = { isMetaMask: true, on(ev, f) { (listeners[ev] = listeners[ev] || []).push(f); }, removeListener() {}, async request({ method, params }) {
    if (method === "eth_requestAccounts" || method === "eth_accounts") return [acct];
    if (method === "eth_chainId") return chain;
    if (method === "wallet_switchEthereumChain") { if (!window.__added) throw Object.assign(new Error("Unrecognized chain"), { code: 4902 }); return null; }
    if (method === "wallet_addEthereumChain") { window.__added = params[0]; chain = params[0].chainId; localStorage.setItem("e2e-chain", chain); emit("chainChanged", chain); return null; }
    if (method === "wallet_revokePermissions") return null;
    if (method === "eth_sendTransaction") { const r = await window.__sendTx(params[0]); if (r.hash) return r.hash; throw Object.assign(new Error(r.message), { code: r.code }); }
    throw Object.assign(new Error("not supported"), { code: 4200 });
  } };
  const ph = { isPhantom: true, on() {}, removeListener() {}, async request() { throw new Error("no"); } };
  const icon = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>";
  const announce = () => { for (const [name, rdns, provider] of [["MetaMask", "io.metamask", mm], ["Phantom", "app.phantom", ph]]) window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info: { uuid: rdns, name, icon, rdns }, provider }) })); };
  window.addEventListener("eip6963:requestProvider", announce); announce();
})();`;

const troubles: string[] = [];
const requests: { url: string; body: string }[] = [];
const browser = await chromium.launch({ channel: "chrome" });
async function visitor(width = 1280) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, acceptDownloads: true });
  await ctx.exposeFunction("__sendTx", sendTx);
  await ctx.addInitScript(wallet);
  const page = await ctx.newPage();
  page.on("pageerror", (e: Error) => troubles.push(`${page.url()} ${e.message}`));
  page.on("console", (m: { type(): string; text(): string }) => m.type() === "error" && troubles.push(`${page.url()} ${m.text().slice(0, 200)}`));
  page.on("request", (r: { url(): string; postData(): string | null }) => requests.push({ url: r.url(), body: r.postData() ?? "" }));
  return page;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Page = any;
const id = (page: Page, t: string) => page.locator(`[data-testid="${t}"]`);
const picture = (page: Page, name: string) => page.screenshot({ path: `${DIR}/${name}.png`, fullPage: true });

/** On a narrow screen the wallet row is inside the menu. */
async function menu(page: Page, open: boolean) {
  const b = page.getByRole("button", { name: open ? "Open menu" : "Close menu" });
  if (await b.isVisible()) await b.click();
}
async function connect(page: Page) {
  await menu(page, true);
  await page.locator("[data-testid=nav-connect]:visible").first().click();
  await id(page, "wallet-dialog").waitFor();
  const off = await id(page, "wallet-app.phantom").first().isDisabled();
  await id(page, "wallet-io.metamask").click();
  await id(page, "wallet-dialog").waitFor({ state: "detached", timeout: 20_000 });
  await menu(page, true);
  await page.locator("[data-testid=account-chip]:visible").first().waitFor({ timeout: 20_000 });
  await menu(page, false);
  return off;
}
/** Through the app's own menu, because a full reload closes the key. */
async function go(page: Page, path: string) {
  await page.locator(`.nd-app nav a[href="${path}"]`).first().click();
  await page.waitForURL(`**${path}`);
}
async function makeKey(page: Page, name: string) {
  await page.goto(`${BASE}/account`, { waitUntil: "networkidle" });
  await page.fill("#new-password", PASSWORD);
  await page.fill("#new-password-2", PASSWORD);
  await page.getByRole("button", { name: "Make my key" }).click();
  const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download key file" }).click()]);
  const file = `${DIR}/${name}-key.json`;
  await d.saveAs(file);
  const early = (await id(page, "address-text").count()) + (await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("key")).length));
  await page.setInputFiles("[data-testid=check-key] input[type=file]", file);
  await page.fill("#check-password", "wrong password here");
  await page.getByRole("button", { name: "Open the file and finish" }).click();
  await page.getByText("This password does not open the file.").waitFor();
  await page.fill("#check-password", PASSWORD);
  await page.getByRole("button", { name: "Open the file and finish" }).click();
  await id(page, "address-text").waitFor({ timeout: 20_000 });
  return { address: (await id(page, "address-text").textContent()) as string, file, early };
}
async function unlock(page: Page) {
  await page.fill("#unlock-password", PASSWORD);
  await id(page, "unlock").getByRole("button", { name: "Open" }).click();
  await id(page, "unlock").waitFor({ state: "detached", timeout: 20_000 });
}
const balance = async (page: Page, want: string) => {
  const box = id(page, "balance");
  for (let i = 0; i < 60; i++) {
    const t = (await box.textContent()) as string;
    if (t.includes(`balance${want} `)) return true;
    await page.waitForTimeout(500);
  }
  console.log("   balance shown:", await box.textContent(), "wanted", want);
  return false;
};

// ------------------------------------------------------------------ accounts on the copy: ETH, and 5,000 real USDG from a holder
const FROM = await rpc("eth_blockNumber");
const ISSUER = `0x${String(await rpc("eth_call", [{ to: USDG, data: toFunctionSelector("function defaultAdmin()") }, "latest"])).slice(-40)}`;
for (const who of [WALLET, "0x0000000000000000000000000000000000e2e002", HOLDER, ISSUER]) {
  await rpc("anvil_impersonateAccount", [who]);
  await rpc("anvil_setBalance", [who, "0xde0b6b3a7640000"]);
}
const usdg = parseAbi(["function transfer(address,uint256)", "function grantRole(bytes32,address)", "function pause()", "function unpause()", "function freeze(address)", "function unfreeze(address)"]);
const asToken = async (from: string, functionName: string, args: unknown[] = []) => {
  const hash = await rpc("eth_sendTransaction", [{ from, to: USDG, data: encodeFunctionData({ abi: usdg, functionName, args } as never) }]);
  let done = null;
  while (!(done = await rpc("eth_getTransactionReceipt", [hash]))) await new Promise((x) => setTimeout(x, 100));
  if (BigInt(done.status) !== 1n) throw new Error(`${functionName} failed`);
};
await asToken(HOLDER, "transfer", [WALLET, 5000n * USD]);
for (const role of ["0x139c2898040ef16910dc9f44dc697df79363da767d8bc92f2e310312b816e46d", keccak256(toHex("ASSET_PROTECTION_ROLE"))]) await asToken(ISSUER, "grantRole", [role, ISSUER]);

// ------------------------------------------------------------------ the owner deploys
const team = await visitor();
await team.goto(`${BASE}/account`, { waitUntil: "networkidle" });
ok("wallet dialog: Phantom is listed but off, and Robinhood Chain is added", (await connect(team)) && (await team.evaluate(() => (window as never as { __added: { chainId: string } }).__added.chainId)) === "0x1237");
const made: Record<string, string> = {};
const created: Record<string, { address: string; tx: string }> = {};
for (const c of creation as unknown as Creation[]) {
  const hash = await rpc("eth_sendTransaction", [{ from: WALLET, data: creationInput(c, made), gas: "0x1000000" }]);
  let done = null;
  while (!(done = await rpc("eth_getTransactionReceipt", [hash]))) await new Promise((x) => setTimeout(x, 100));
  if (BigInt(done.status) !== 1n) throw new Error(`${c.name} was not deployed`);
  made[c.name] = done.contractAddress;
  created[c.name] = { address: done.contractAddress, tx: hash };
}
ok("six contracts deployed, pool where expected; the site has no deploy page", made.NooduPool.toLowerCase() === POOL.toLowerCase() && (await view(POOL, POOL_ABI, "groupCount")) === 0n && (await fetch(`${BASE}/deploy`)).status === 404);
writeFileSync(`${DIR}/deploy.json`, JSON.stringify(created, null, 1)); // for scripts/verify-deployment.mts

// ------------------------------------------------------------------ keys
const a = await makeKey(team, "team");
ok("key: no address and nothing stored before the file is opened again; wrong password refused", a.early === 0 && a.address.startsWith("noodu1"));
if (EXIT) {
  const code = String(await rpc("eth_getCode", [POOL, "latest"]));
  await rpc("anvil_setCode", [POOL, code.replaceAll("62010000", `62${SMALL.toString(16).padStart(6, "0")}`).replace("61ffff1901", `61${(SMALL - 1).toString(16).padStart(4, "0")}1901`)]);
  ok("(setup) the pool on the local chain lasts for three transactions", (await view(POOL, POOL_ABI, "MAX_GROUPS")) === BigInt(SMALL));
  await go(team, "/deposit");
  for (const [i, n] of ["200", "100", "50"].entries()) {
    await team.fill("#amount", n);
    if (!i) await id(team, "accept-risks").check();
    await team.getByRole("button", { name: "1 of 2: approve this amount" }).click();
    await team.getByRole("button", { name: "2 of 2: deposit" }).click({ timeout: 20_000 });
    await team.waitForFunction((k: number) => document.querySelector("[data-testid=done]") && document.querySelector("[data-testid=checked]")?.textContent?.startsWith(`${k} transaction`), i + 1, { timeout: 90_000 });
  }
  await team.fill("#amount", "10");
  await id(team, "pool-used").waitFor({ timeout: 20_000 });
  ok("full pool: the deposit form says so and is off, before an approval costs gas", (await id(team, "go").isDisabled()) && (await view(TOKEN, TOKEN_ABI, "allowance", [WALLET, POOL])) === 0n);
  await go(team, "/withdraw");
  await team.getByText("The pool is full, so everything goes out in whole notes.").waitFor();
  const OUT = "0x00000000000000000000000000000000deadbee2";
  await team.fill("#to", OUT);
  await picture(team, "exit");
  await team.getByRole("button", { name: "Take everything out" }).click();
  await id(team, "job-record").waitFor({ timeout: 120_000 });
  await picture(team, "exit-done");
  ok("full pool: three notes leave in two exits, all 350 arrive", (await view(TOKEN, TOKEN_ABI, "balanceOf", [OUT])) === 350n * USD && (await view(POOL, POOL_ABI, "held")) === 0n && (await balance(team, "0")) && seen.filter((s) => s.fn === "exit").length === 2);
  ok("exits: forged proof and second use refused", seen.every((s) => PROOF.test(s.forged) && s.again === "AlreadySpent"));
  await team.reload({ waitUntil: "networkidle" });
  await unlock(team);
  ok("after a reload the balance is still 0 and complete", await balance(team, "0"));
  ok("no page error and no console error", troubles.length === 0, troubles.slice(0, 5).join("\n"));
  await browser.close();
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
const friend = await visitor(390);
const b = await makeKey(friend, "friend");

// ------------------------------------------------------------------ deposit
await go(team, "/deposit");
await team.getByText("In your wallet: 5,000 USDG").waitFor({ timeout: 20_000 });
ok("deposit page: both limits and the room left", /500 USDG.*10,000 USDG.*10,000 USDG/s.test((await id(team, "limits").textContent()) as string));
await team.fill("#amount", "500");
await picture(team, "deposit-risks");
const off = async () => team.locator("[data-testid=go]").isDisabled();
const before = !(await id(team, "accept-risks").isChecked()) && (await off());
await id(team, "accept-risks").check();
await team.fill("#amount", "500.000001");
const above = await off();
await team.fill("#amount", "500");
ok("first deposit: off until the risks are accepted by hand, and one unit above the limit is refused", before && above && !(await off()));
await team.getByRole("button", { name: "1 of 2: approve this amount" }).click();
await team.getByRole("button", { name: "2 of 2: deposit" }).waitFor({ timeout: 20_000 });
ok("approval: exactly the amount, never open", (await view(TOKEN, TOKEN_ABI, "allowance", [WALLET, POOL])) === 500n * USD);
await team.getByRole("button", { name: "2 of 2: deposit" }).click({ timeout: 20_000 });
await id(team, "done").waitFor({ timeout: 90_000 });
ok("deposit: 500 in the pool and in the private balance, nothing left approved", (await view(POOL, POOL_ABI, "held")) === 500n * USD && (await balance(team, "500")) && (await view(TOKEN, TOKEN_ABI, "allowance", [WALLET, POOL])) === 0n);
await id(team, "room").getByText("9,500 USDG").waitFor({ timeout: 20_000 });
ok("after it: 9,500 left, and the risks are not asked again", (await id(team, "risks").count()) === 0);
await picture(team, "deposit");

// ------------------------------------------------------------------ one private send
await go(team, "/send");
await team.fill("#amount", "25.5");
await team.fill("#to", b.address);
await team.fill("#memo", MEMO);
await id(team, "go").click();
await id(team, "job-record").waitFor({ timeout: 90_000 });
ok("send: 25.50 left the balance", await balance(team, "474.50"));
await picture(team, "send");

// ------------------------------------------------------------------ payout from a file, stopped half way
await go(team, "/payout");
const others = await Promise.all(Array.from({ length: 16 }, async () => (await keysFrom(newSeed())).text));
const csv = ["address,amount,memo", `${b.address},100.25,"October, design"`, ...others.map((o, i) => `${o},${i + 1},row ${i + 2}`)].join("\n");
writeFileSync(`${DIR}/bad.csv`, csv.replace(",1,row 2", ',"1,000",row 2') + "\n0x0000000000000000000000000000000000e2e001,5,");
writeFileSync(`${DIR}/payout.csv`, csv);
await team.setInputFiles("input[type=file]", `${DIR}/bad.csv`);
await id(team, "csv-problems").waitFor();
ok("csv: two bad lines are named and nothing can be paid", /Line 3.*Line 19/s.test((await id(team, "csv-problems").textContent()) as string) && (await id(team, "go").isDisabled()));
await team.setInputFiles("input[type=file]", `${DIR}/payout.csv`);
await id(team, "csv-preview").getByText("17 payments, 236.25 USDG").waitFor();
ok("csv: 17 rows are two transactions", /2 transactions/.test((await id(team, "csv-preview").textContent()) as string));
await picture(team, "payout");
await team.locator("input[type=checkbox]").check();
await id(team, "go").click();
// The first transaction goes through, the second is declined in the wallet.
await team.locator('[data-testid=stage]:has-text("Transaction 2 of 2")').waitFor({ timeout: 90_000 });
refuseNext = true;
await id(team, "unfinished").waitFor({ timeout: 90_000 });
ok("payout: declined in the wallet, the rest waits and no new list can be started", (await team.locator("#csv").count()) === 0 && /1 done/.test((await id(team, "unfinished").textContent()) as string));
await picture(team, "unfinished");
await team.reload({ waitUntil: "networkidle" });
await unlock(team);
await id(team, "unfinished").getByRole("button", { name: "Continue" }).click();
await id(team, "job-record").waitFor({ timeout: 90_000 });
ok("payout: continued after a reload, each person paid once", await balance(team, "238.25"));
ok("payout: 17 receipts", (await team.locator('[data-testid=job-record] button[aria-label^="Download the receipt"]').count()) === 17);
await picture(team, "payout-done");

// ------------------------------------------------------------------ the person who was paid
await friend.reload({ waitUntil: "networkidle" });
await unlock(friend);
ok("receiver: 125.75 found in the browser, with both memos", (await balance(friend, "125.75")) && /October, design/.test((await id(friend, "notes").textContent()) as string) && ((await id(friend, "notes").textContent()) as string).includes(MEMO));
await picture(friend, "account-390");
const [rd] = await Promise.all([friend.waitForEvent("download"), id(friend, "notes").getByRole("button", { name: "Receipt" }).first().click()]);
await rd.saveAs(`${DIR}/receipt.json`);

await go(friend, "/withdraw");
await connect(friend);
await balance(friend, "125.75");
const FRESH = "0x00000000000000000000000000000000DeaDBeef";
await friend.fill("#amount", "120");
await friend.fill("#to", FRESH.toLowerCase());
await id(friend, "link-warning").getByText("With so few").waitFor();
ok("withdraw page: says that the sending wallet is public, and that it differs from the receiver", /the wallet that sends this transaction \(yours: 0x0000…e001\)/.test((await id(friend, "link-warning").textContent()) as string) && (await id(friend, "two-wallets").count()) === 1);
await picture(friend, "withdraw-390");
await id(friend, "go").click(); // needs both notes
await id(friend, "job-record").waitFor({ timeout: 90_000 });
ok("withdrawal: 120 arrived, 5.75 stays private", (await view(TOKEN, TOKEN_ABI, "balanceOf", [FRESH])) === 120n * USD && (await balance(friend, "5.75")));
ok("pool: money held equals deposits minus withdrawals, and equals its token balance", (await view(POOL, POOL_ABI, "held")) === 380n * USD && (await view(TOKEN, TOKEN_ABI, "balanceOf", [POOL])) === 380n * USD);

// ------------------------------------------------------------------ the issuer of USDG stops the token, then freezes the pool
for (const [stop, start, args, words] of [["pause", "unpause", [], /has paused the token/], ["freeze", "unfreeze", [POOL], /has frozen one of the two accounts/]] as const) {
  await asToken(ISSUER, stop, [...args]);
  await friend.fill("#amount", "1");
  await friend.fill("#to", FRESH.toLowerCase());
  await id(friend, "go").click();
  await friend.getByText(words).first().waitFor({ timeout: 90_000 });
  const kept = (await view(POOL, POOL_ABI, "held")) === (stop === "pause" ? 380n : 379n) * USD;
  await asToken(ISSUER, start, [...args]);
  await id(friend, "unfinished").getByRole("button", { name: "Continue" }).click();
  await id(friend, "job-record").waitFor({ timeout: 90_000 });
  ok(`USDG ${stop}: the page says why, nothing is lost, and the same withdrawal works afterwards`, kept && (await balance(friend, stop === "pause" ? "4.75" : "3.75")));
}

// ------------------------------------------------------------------ receipts
const reader = await visitor(1024);
await reader.goto(`${BASE}/receipt`, { waitUntil: "networkidle" });
await reader.setInputFiles("input[type=file]", `${DIR}/receipt.json`);
await id(reader, "receipt-found").waitFor({ timeout: 30_000 });
await picture(reader, "receipt");
const r = JSON.parse(readFileSync(`${DIR}/receipt.json`, "utf8"));
writeFileSync(`${DIR}/receipt-changed.json`, JSON.stringify({ ...r, amount: "999000000" }));
await reader.setInputFiles("input[type=file]", `${DIR}/receipt-changed.json`);
await id(reader, "receipt-bad").waitFor();
ok("receipt: a true one is found on chain, a changed amount is refused", true);

// ------------------------------------------------------------------ the simulation: no key, no wallet, the contracts of this run
{
  const p = await visitor();
  const [groups, sent, asked] = [await view(POOL, POOL_ABI, "groupCount"), seen.length, requests.length];
  await p.goto(`${BASE}/payout#try`, { waitUntil: "networkidle" });
  await id(p, "sim-load").click();
  await id(p, "sim-total").waitFor();
  await id(p, "sim-run").click();
  await id(p, "sim-lines").waitFor({ timeout: 90_000 });
  const got = await id(p, "sim-lines").locator("li").evaluateAll((l: Element[]) => l.map((x) => x.getAttribute("data-got")));
  ok("simulation: true proof accepted, one digit changed refused, pool as it is refused, pool told about the balance accepted", got.join() === "accepted,refused,refused,accepted", got.join());
  const mine = requests.slice(asked);
  ok("simulation: nothing is sent, the pool keeps nothing, and this site gets none of the questions", (await view(POOL, POOL_ABI, "groupCount")) === groups && seen.length === sent && mine.every((q) => !/eth_send/.test(q.body)) && mine.filter((q) => q.url.startsWith(BASE)).every((q) => q.body.length < 1000));
  await p.locator("#sim-csv").fill(await p.locator("#sim-csv").inputValue().then((v: string) => v.replace(",80,", ",800,")));
  ok("simulation: a file larger than the throwaway balance is stopped", (await id(p, "sim-stop").isVisible()) && (await id(p, "sim-run").isDisabled()));
  await p.close();
}

// ------------------------------------------------------------------ one payout, two tabs
const events = async () => ((await rpc("eth_getLogs", [{ address: POOL, fromBlock: FROM, toBlock: "latest" }])) as Parameters<typeof decodeTransaction>[0][]).map(decodeTransaction).filter((e): e is PoolEvent => e !== null);
/** What a key really received, read from the chain without the site. */
async function received(k: Keys) {
  let sum = 0n;
  for (const e of await events()) for (let i = 0; i < e.commitments.length; i++) sum += (await open(k, BigInt(e.commitments[i]), envelopeAt(e.notes, i)))?.amount ?? 0n;
  return sum;
}
const ann = await keysFrom(newSeed());
const bob = await keysFrom(newSeed());
const extra = await Promise.all(Array.from({ length: 14 }, async () => (await keysFrom(newSeed())).text));
const list = [`${ann.text},10,one`, ...extra.map((x) => `${x},1,`), `${bob.text},20,two`].join("\n"); // ann is paid by the first transaction, bob by the second
await go(team, "/account");
await go(team, "/payout");
await team.fill("#csv", list);
await id(team, "sure").check();
refuseNext = true;
await id(team, "go").click();
await id(team, "unfinished").waitFor({ timeout: 90_000 });
/** A second tab of the same browser. `deaf`: it does not hear about changes in storage, as if it had been asleep. */
async function tab(deaf: boolean, shows = "unfinished") {
  const p = await team.context().newPage();
  if (deaf) await p.addInitScript(`window.addEventListener("storage", (e) => e.stopImmediatePropagation(), true)`);
  await p.goto(`${BASE}/payout`, { waitUntil: "networkidle" });
  await unlock(p);
  await id(p, shows).waitFor({ timeout: 30_000 });
  return p;
}
const deaf = await tab(true);
const awake = await tab(false);
await id(team, "unfinished").getByRole("button", { name: "Continue" }).click();
await id(team, "stage").waitFor();
await id(deaf, "unfinished").getByRole("button", { name: "Continue" }).click();
await id(deaf, "error").waitFor({ timeout: 30_000 });
ok("two tabs at once: the second one is told that a payment is running", /already running in another tab/.test((await id(deaf, "error").textContent()) as string));
await id(team, "job-record").waitFor({ timeout: 90_000 });
ok("form: empty and its button off after a payout that was finished with Continue", (await team.locator("#csv").inputValue()) === "" && (await id(team, "sure").count()) === 0 && (await id(team, "go").isDisabled()));
await id(awake, "unfinished").waitFor({ state: "detached", timeout: 20_000 });
await id(deaf, "unfinished").getByRole("button", { name: "Continue" }).click();
await id(deaf, "job-record").waitFor({ timeout: 90_000 });
ok("two tabs: Continue in a tab with old data pays nobody again", (await received(ann)) === 10n * USD && (await received(bob)) === 20n * USD, `${await received(ann)} ${await received(bob)}`);
await picture(deaf, "second-tab");
await deaf.close();
await awake.close();
await team.fill("#csv", list.split("\n").reverse().join("\n"));
await id(team, "paid-before").waitFor();
await id(team, "sure").check();
const stopped = await id(team, "go").isDisabled();
await picture(team, "paid-before");
await id(team, "again").check();
ok("the same list again: a warning, and a second tick before it can be paid", stopped && !(await id(team, "go").isDisabled()));

// ------------------------------------------------------------------ a payout that never landed, and a receiver who pretends it did
const friendKeys = await keysFrom((await openBox(readBox(readFileSync(b.file, "utf8"))!, PASSWORD))!);
const victim = await keysFrom(newSeed());
await team.fill("#csv", [`${victim.text},50,rent`, ...Array.from({ length: 14 }, () => `${b.address},0.1,`)].join("\n"));
await id(team, "sure").check();
loseNext = true;
await id(team, "go").click();
await id(team, "unfinished").waitFor({ timeout: 90_000 });
{
  const call = decodeFunctionData({ abi: POOL_ABI, data: lost as `0x${string}` }) as unknown as { args: [{ commitments: string[]; notes: string }] };
  const tree = new NoteTree();
  const mine: OwnedNote[] = [];
  const spent = new Set<string>();
  for (const e of await events()) {
    e.nullifiers.forEach((n) => spent.add(n));
    for (let i = 0; i < e.commitments.length; i++) {
      const n = await open(friendKeys, BigInt(e.commitments[i]), envelopeAt(e.notes, i));
      if (n && n.amount > 0n) mine.push({ ...n, commitment: BigInt(e.commitments[i]), index: tree.size * 16 + i });
    }
    tree.addGroup(e.commitments.map(BigInt));
  }
  // The friend copies the first commitment of ours that they can open into a payment to themselves.
  let k = -1;
  let copy: Awaited<ReturnType<typeof open>> = null;
  while (!copy) copy = await open(friendKeys, BigInt(call.args[0].commitments[++k]), envelopeAt(call.args[0].notes, k));
  const spend = mine.find((n) => n.amount > copy.amount && !spent.has(hex32(nullifierOf(n.commitment, BigInt(n.index), friendKeys.spendKey))))!;
  const f = await build({ where: { chainId: 4663, pool: POOL as `0x${string}` }, action: "send", keys: friendKeys, tree, spend: [spend], pay: [{ to: friendKeys.address, amount: copy.amount }] });
  const w = f.witness as { outputs: { blinding: string }[]; commitments: string[] };
  const at = f.sealed.findIndex((s) => s.note.amount === copy.amount);
  w.outputs[at].blinding = hex32(copy.blinding);
  w.commitments[at] = f.commitments[at] = call.args[0].commitments[k] as `0x${string}`;
  const prover = await nodeProver();
  const proof = await prover.prove(f);
  await prover.close();
  const hash = await rpc("eth_sendTransaction", [{ from: "0x0000000000000000000000000000000000e2e002", to: POOL, gas: "0x7a1200", data: encodeFunctionData({ abi: POOL_ABI, functionName: "send", args: [{ root: f.root, nullifiers: f.nullifiers, commitments: f.commitments, notes: f.notes, proof }] } as never) }]);
  await team.waitForTimeout(500);
  ok("(setup) a payment with a copied commitment landed", BigInt((await rpc("eth_getTransactionReceipt", [hash])).status) === 1n);
}
await id(team, "unfinished").getByRole("button", { name: "Continue" }).click();
await id(team, "job-record").waitFor({ timeout: 90_000 });
ok("a copied commitment does not count as our payout: the person really got 50", (await received(victim)) === 50n * USD);

// ------------------------------------------------------------------ a payout that landed, and an RPC that shows it as another one
type Route = { fetch(o?: { url: string }): Promise<{ json(): Promise<never> }>; fulfill(o: object): Promise<void>; continue(): Promise<void>; request(): { url(): string; postData(): string | null } };
const OTHER = "0x0000000000000000000000000000000000e2e002";
const land = async (data: string) => {
  const hash = await rpc("eth_sendTransaction", [{ from: OTHER, to: POOL, gas: "0x7a1200", data }]);
  await team.waitForTimeout(500);
  return BigInt((await rpc("eth_getTransactionReceipt", [hash])).status) === 1n;
};
/** A payout whose data left the wallet while the page only saw an error. */
async function lose(k: Keys, amount: number, memo: string) {
  await go(team, "/account");
  await go(team, "/payout");
  await team.fill("#csv", `${k.text},${amount},${memo}`);
  await id(team, "sure").check();
  loseNext = true;
  await id(team, "go").click();
  await id(team, "unfinished").waitFor({ timeout: 90_000 });
  return lost;
}
await go(team, "/deposit");
await team.fill("#amount", "100"); // a second note, so that paying twice would be possible
await team.getByRole("button", { name: "1 of 2: approve this amount" }).click();
// The RPC adds a transaction that does not exist to the receipt of this deposit.
await team.route(`${ANVIL}/**`, async (r: Route) => {
  if (JSON.parse(r.request().postData() ?? "{}").method !== "eth_getTransactionReceipt") return r.continue();
  const body = (await (await r.fetch()).json()) as { result: { logs: Parameters<typeof decodeTransaction>[0][] } | null };
  const real = body.result?.logs.find((l) => l.topics[0] === TRANSACTION_TOPIC);
  const e = real && decodeTransaction(real);
  if (real && e) body.result!.logs.push({ ...real, topics: [real.topics[0], hex32(BigInt(e.group + 1)), ...real.topics.slice(2)] });
  return r.fulfill({ json: body });
});
await team.getByRole("button", { name: "2 of 2: deposit" }).click({ timeout: 20_000 });
await id(team, "done").waitFor({ timeout: 90_000 });
const counted = Number(((await id(team, "checked").textContent()) as string).match(/[\d,]+/)![0].replace(",", ""));
ok("a transaction that an RPC adds to a receipt stays out of the list", counted === (await events()).length, `${counted}`);
await team.unroute(`${ANVIL}/**`);
const cara = await keysFrom(newSeed());
ok("(setup) the lost payout landed after all", await land(await lose(cara, 20, "once")));
const word = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as `0x${string}`;
/** What the second RPC does. "bent" receipts repeat the lie of the first one; `spent` replaces its answer about a note. */
type Second = { down?: boolean; bent?: boolean; spent?: object };
const down = (r: Route) => r.fulfill({ json: { jsonrpc: "2.0", id: 1, error: { code: -32000, message: "busy" } } });
/** The first RPC shows another second nullifier for the newest transaction. */
async function lieAbout(all: PoolEvent[], nullifier: `0x${string}`, second: () => Second = () => ({})) {
const bend = (l: Parameters<typeof decodeTransaction>[0]) => {
  const e = l.topics[0] === TRANSACTION_TOPIC ? decodeTransaction(l) : null;
  if (e?.group !== all.length - 1) return l;
  // One padding number changed: the tree root does not cover it, so length and root still match the contract.
  return { ...l, data: encodeAbiParameters([{ type: "uint64" }, { type: "bytes32[2]" }, { type: "bytes32[]" }, { type: "bytes" }], [0n, [e.nullifiers[0] as `0x${string}`, nullifier], e.commitments as `0x${string}`[], e.notes as `0x${string}`]) };
};
await team.route(`${SECOND}/**`, async (r: Route) => {
  const q = JSON.parse(r.request().postData() ?? "{}");
  const s = second();
  if (s.down) return down(r);
  if (s.spent && q.method === "eth_call" && q.params[0].data.startsWith(SPENT)) return r.fulfill({ json: { jsonrpc: "2.0", id: 1, ...s.spent } });
  if (!s.bent || q.method !== "eth_getTransactionReceipt") return r.continue();
  const body = (await (await r.fetch()).json()) as { result: { logs: Parameters<typeof bend>[0][] } | null };
  return r.fulfill({ json: { ...body, result: body.result && { ...body.result, logs: body.result.logs.map(bend) } } });
});
await team.route(`${ANVIL}/**`, async (r: Route) => {
  const q = JSON.parse(r.request().postData() ?? "{}");
  if (q.method !== "eth_getLogs") return r.continue();
  const lie = ((await (await r.fetch()).json()) as { result: Parameters<typeof bend>[0][] }).result.map(bend);
  return r.fulfill({ json: { jsonrpc: "2.0", id: 1, result: lie } });
});
// This site's copy has not seen the newest transaction yet, so its digest cannot contradict the RPC.
await team.route("**/api/events?digest=*", async (r: Route) => r.fulfill({ json: await (await r.fetch({ url: r.request().url().replace(/digest=\d+/, `digest=${all.length - 1}`) })).json() }));
}
const honest = async () => {
  await team.unroute(`${ANVIL}/**`);
  await team.unroute(`${SECOND}/**`);
  await team.unroute("**/api/events?digest=*");
};
const SPENT = encodeFunctionData({ abi: POOL_ABI, functionName: "spent", args: [word(0)] } as never).slice(0, 10);
const all = await events();
await lieAbout(all, word(7));
await id(team, "unfinished").getByRole("button", { name: "Continue" }).click();
await id(team, "decision").waitFor({ timeout: 90_000 });
const still = async (p: Page) => (await received(cara)) === 20n * USD && (await events()).length === all.length && (await id(p, "decision").count()) === 1 && !(await id(p, "decided").isChecked()) && (await id(p, "pay-again").isDisabled()) && (await p.getByRole("button", { name: /^(Continue|Discard)$/ }).count()) === 0;
ok("RPC shows our landed payout as somebody else's: the page asks and sends nothing", await still(team));
await id(team, "decision").screenshot({ path: `${DIR}/decision-1440.png`, style: "header{visibility:hidden}" });
await id(team, "decision").getByRole("button", { name: "Check the chain again" }).click();
await id(team, "error").waitFor({ timeout: 90_000 });
ok("checking again with the same lie still asks and sends nothing", await still(team));
const second = await tab(false, "decision");
ok("a second tab shows the same question", await still(second));
await team.setViewportSize({ width: 390, height: 900 });
await id(team, "decision").screenshot({ path: `${DIR}/decision-390.png`, style: "header{visibility:hidden}" });
const reach = await team.evaluate(() => document.documentElement.scrollWidth);
ok("the question fits a width of 390", reach === 390, `${reach}`);
await team.setViewportSize({ width: 1440, height: 900 });
await honest();
await team.reload({ waitUntil: "networkidle" });
await unlock(team);
await id(team, "decision").waitFor({ timeout: 30_000 });
ok("the question is still there after a reload, also with an honest RPC", await still(team));
await id(team, "decision").getByRole("button", { name: "Check the chain again" }).click();
await id(team, "job-record").waitFor({ timeout: 90_000 });
ok("with an honest RPC the same payout is found and finished", (await received(cara)) === 20n * USD && (await events()).length === all.length);
await id(second, "decision").waitFor({ state: "detached", timeout: 20_000 });
await second.close();

// ------------------------------------------------------------------ a payout that can still land, and an RPC that says it cannot
const finn = await keysFrom(newSeed());
{
  const call = decodeFunctionData({ abi: POOL_ABI, data: (await lose(finn, 15, "open")) as `0x${string}` }) as unknown as { args: [{ nullifiers: `0x${string}`[] }] };
  const known = await events();
  let answer: Second = {};
  await lieAbout(known, call.args[0].nullifiers[0], () => answer);
  const off = async () => (await id(team, "pay-again").isDisabled()) && (await id(team, "why-not").count()) === 1 && (await received(finn)) === 0n && (await events()).length === known.length;
  await id(team, "unfinished").getByRole("button", { name: "Continue" }).click();
  await id(team, "decision").waitFor({ timeout: 90_000 });
  await id(team, "decided").check();
  ok("a list calls our open payout dead and the contract does not: paying again stays off, with the reason", (await off()) && /says no note was used/.test((await id(team, "decision").textContent()) as string));
  await id(team, "decision").screenshot({ path: `${DIR}/decision-open-1440.png`, style: "header{visibility:hidden}" });
  await team.setViewportSize({ width: 390, height: 900 });
  await id(team, "decision").screenshot({ path: `${DIR}/decision-open-390.png`, style: "header{visibility:hidden}" });
  await team.setViewportSize({ width: 1440, height: 900 });
  const again = async () => {
    await id(team, "decision").getByRole("button", { name: "Check the chain again" }).click();
    await id(team, "error").waitFor({ timeout: 90_000 });
    await id(team, "decision").waitFor({ timeout: 90_000 });
    await id(team, "decided").check();
  };
  const says = async (x: RegExp) => x.test((await id(team, "decision").textContent()) as string);
  answer = { down: true };
  await again();
  ok("the second RPC is down: the no of the first one still counts", (await off()) && (await says(/says no note was used/)) && (await says(/Second public RPCno answer/)));
  answer = { spent: { result: word(1) } };
  await again();
  ok("the second RPC calls the note spent but shows another transaction: paying again stays off", (await off()) && (await says(/shows something else/)));
  answer = { spent: { result: word(1) }, bent: true };
  await again();
  const on = await id(team, "pay-again").isEnabled();
  answer = {}; // both are asked again when the button is pressed
  await id(team, "pay-again").click();
  await id(team, "why-not").waitFor({ timeout: 90_000 });
  ok("the second source is asked again at the press: nothing new is made or sent", on && (await off()) && /no new payment was made/.test((await id(team, "error").textContent()) as string));
  await honest();
  await id(team, "same-again").click();
  await id(team, "job-record").waitFor({ timeout: 90_000 });
  ok("the same transaction is offered instead, and pays once", (await received(finn)) === 15n * USD && (await events()).length === known.length + 1);
}

// ------------------------------------------------------------------ a payout whose note was really spent elsewhere
const teamKeys = await keysFrom((await openBox(readBox(readFileSync(a.file, "utf8"))!, PASSWORD))!);
/** A lost payout of `amount`, after which the same key on another device moves its note. */
async function overtaken(to: Keys, amount: number, memo: string) {
  const call = decodeFunctionData({ abi: POOL_ABI, data: (await lose(to, amount, memo)) as `0x${string}` }) as unknown as { args: [{ nullifiers: string[] }] };
  const tree = new NoteTree();
  let note: OwnedNote | null = null;
  for (const e of await events()) {
    for (let i = 0; i < e.commitments.length; i++) {
      const n = await open(teamKeys, BigInt(e.commitments[i]), envelopeAt(e.notes, i));
      const o = n && { ...n, commitment: BigInt(e.commitments[i]), index: tree.size * 16 + i };
      if (o && call.args[0].nullifiers.includes(hex32(nullifierOf(o.commitment, BigInt(o.index), teamKeys.spendKey)))) note = o;
    }
    tree.addGroup(e.commitments.map(BigInt));
  }
  const f = await build({ where: { chainId: 4663, pool: POOL as `0x${string}` }, action: "send", keys: teamKeys, tree, spend: [note!], pay: [{ to: teamKeys.address, amount: 1n }] });
  const prover = await nodeProver();
  const proof = await prover.prove(f);
  await prover.close();
  ok("(setup) the note of the lost payout was spent by another transaction", await land(encodeFunctionData({ abi: POOL_ABI, functionName: "send", args: [{ root: f.root, nullifiers: f.nullifiers, commitments: f.commitments, notes: f.notes, proof }] } as never)));
}
const dora = await keysFrom(newSeed());
await overtaken(dora, 30, "void");
await team.route(`${SECOND}/**`, down);
await id(team, "unfinished").getByRole("button", { name: "Continue" }).click();
await id(team, "decision").waitFor({ timeout: 90_000 });
ok("a note spent on another device: the page asks first", (await received(dora)) === 0n && (await id(team, "pay-again").isDisabled()));
await id(team, "decided").check();
ok("only the RPC that supplied the list answers: the part waits, although it says the truth", (await id(team, "pay-again").isDisabled()) && /no independent answer.*A second source has to confirm this first\. Try again later\./s.test((await id(team, "decision").textContent()) as string) && (await id(team, "same-again").isEnabled()) && (await id(team, "not-again").isEnabled()));
await team.unroute(`${SECOND}/**`);
await id(team, "decision").getByRole("button", { name: "Check the chain again" }).click();
await id(team, "why-not").waitFor({ state: "detached", timeout: 90_000 });
await id(team, "decision").waitFor({ timeout: 90_000 });
await id(team, "decided").check();
await id(team, "pay-again").click();
await id(team, "job-record").waitFor({ timeout: 90_000 });
ok("two sources agree: after the answer the payout is made anew, and pays once", (await received(dora)) === 30n * USD);
const eve = await keysFrom(newSeed());
await overtaken(eve, 5, "closed");
await id(team, "unfinished").getByRole("button", { name: "Continue" }).click();
await id(team, "decision").waitFor({ timeout: 90_000 });
const beforeClosing = (await events()).length;
await id(team, "not-again").click();
await id(team, "decision").waitFor({ state: "detached", timeout: 20_000 });
await team.fill("#csv", `${eve.text},5,closed`);
await id(team, "paid-before").waitFor();
ok("do not pay again: nothing is sent, and the same list brings a warning", (await received(eve)) === 0n && (await events()).length === beforeClosing);
await go(team, "/account");
await id(team, "closed").first().waitFor();
await picture(team, "closed");

// ------------------------------------------------------------------ a sender who writes garbage into the envelope and holds a true receipt
{
  const tree = new NoteTree();
  const mine: OwnedNote[] = [];
  const spent = new Set<string>();
  for (const e of await events()) {
    e.nullifiers.forEach((n) => spent.add(n));
    for (let i = 0; i < e.commitments.length; i++) {
      const n = await open(teamKeys, BigInt(e.commitments[i]), envelopeAt(e.notes, i));
      if (n && n.amount > 2n * USD) mine.push({ ...n, commitment: BigInt(e.commitments[i]), index: tree.size * 16 + i });
    }
    tree.addGroup(e.commitments.map(BigInt));
  }
  const spend = mine.find((n) => !spent.has(hex32(nullifierOf(n.commitment, BigInt(n.index), teamKeys.spendKey))))!;
  const where = { chainId: 4663, pool: POOL as `0x${string}` };
  const f = await build({ where, action: "send", keys: teamKeys, tree, spend: [spend], pay: [{ to: friendKeys.address, amount: 2n * USD }] });
  const i = f.sealed.findIndex((s) => s.note.owner === friendKeys.address.owner);
  const junk = Buffer.from(crypto.getRandomValues(new Uint8Array(120))).toString("hex");
  f.notes = `0x${f.notes.slice(2, 2 + 240 * i)}${junk}${f.notes.slice(2 + 240 * (i + 1))}`;
  f.witness.context = hex32(contextOf(where, "send", "0x0000000000000000000000000000000000000000", 0n, f.notes));
  const prover = await nodeProver();
  const proof = await prover.prove(f);
  await prover.close();
  ok("(setup) a payment with a useless envelope landed", await land(encodeFunctionData({ abi: POOL_ABI, functionName: "send", args: [{ root: f.root, nullifiers: f.nullifiers, commitments: f.commitments, notes: f.notes, proof }] } as never)));
  const { note, commitment } = f.sealed[i];
  writeFileSync(`${DIR}/receipt-junk.json`, JSON.stringify(makeReceipt({ pool: POOL, address: b.address, amount: note.amount, memo: "", blinding: note.blinding, commitment })));
  /** The balance on the page, or NaN while the page is still reading the pool and shows none. */
  const shown = async () => Number(((await id(friend, "balance").first().textContent()) as string).match(/balance([\d.,]+) /)?.[1] ?? NaN);
  const wait = async (want: number) => {
    for (let k = 0; k < 60 && !(Math.abs((await shown()) - want) < 1e-9); k++) await friend.waitForTimeout(500);
    return Math.abs((await shown()) - want) < 1e-9;
  };
  await go(friend, "/account");
  await id(friend, "balance").getByRole("button").click();
  await friend.waitForTimeout(4000);
  const had = await shown();
  if (Number.isNaN(had)) throw new Error("The balance did not load.");
  await friend.locator('.nd-applinks a[href="/receipt"]').click();
  await friend.waitForURL("**/receipt");
  await friend.setInputFiles("input[type=file]", `${DIR}/receipt-junk.json`);
  await id(friend, "receipt-found").waitFor({ timeout: 60_000 });
  await friend.getByRole("button", { name: "Check with my key" }).click();
  await id(friend, "receipt-taken").getByText("Added to your private balance").waitFor({ timeout: 20_000 });
  await picture(friend, "receipt-taken-390");
  await friend.goto(`${BASE}/withdraw`, { waitUntil: "networkidle" });
  await unlock(friend);
  ok("receiver: the receipt brings the 2 back into the balance, also after a reload", await wait(had + 2), `${had} -> ${await shown()}`);
  await friend.locator('.nd-applinks a[href="/account"]').click();
  await friend.waitForURL("**/account");
  await friend.getByRole("button", { name: "Remove the key from this browser" }).click();
  const warned = (await id(friend, "forget-taken").textContent()) ?? "";
  const off = await id(friend, "forget-go").isDisabled();
  const [file] = await Promise.all([friend.waitForEvent("download"), friend.getByRole("button", { name: "Receipt for 2" }).click()]);
  const again = JSON.parse(readFileSync((await file.path())!, "utf8")) as { commitment: string };
  await picture(friend, "forget-390");
  await id(friend, "forget-agree").check();
  const on = await id(friend, "forget-go").isEnabled();
  await friend.getByRole("button", { name: "Keep it" }).click();
  ok("removing the key: the payment from a receipt is named, its receipt can be saved, and Remove is off until confirmed", /1 payment here came from a receipt.*key file alone does not/.test(warned) && off && on && again.commitment === hex32(commitment));
  await friend.goto(`${BASE}/withdraw`, { waitUntil: "networkidle" });
  await unlock(friend);
  await wait(had + 2);
  const heldBefore = await view(POOL, POOL_ABI, "held");
  await friend.fill("#amount", "2");
  await friend.fill("#to", FRESH.toLowerCase());
  await id(friend, "go").click();
  await id(friend, "job-record").waitFor({ timeout: 90_000 });
  ok("and it can be spent", (await wait(had)) && (await view(POOL, POOL_ABI, "held")) === heldBefore - 2n * USD);
}

// ------------------------------------------------------------------ a site or an RPC that lies about the list
const truth = ((await id(friend, "balance").first().textContent()) as string).match(/balance([\d.,]+) /)![1];
async function liar(o: { site?: (j: never) => unknown; logs?: (l: { data: string }[], from: number, to: number) => unknown }) {
  const page = await visitor();
  if (o.site) await page.route("**/api/events*", async (r: Route) => r.fulfill({ json: o.site!(await (await r.fetch()).json()) }));
  if (o.logs)
    for (const url of [ANVIL, SECOND]) await page.route(`${url}/**`, async (r: Route) => {
      const q = JSON.parse(r.request().postData() ?? "{}");
      if (q.method !== "eth_getLogs") return r.continue();
      const all = ((await (await r.fetch()).json()) as { result: { data: string }[] }).result;
      return r.fulfill({ json: { jsonrpc: "2.0", id: 1, ...(o.logs!(all, Number(q.params[0].fromBlock), Number(q.params[0].toBlock)) as object) } });
    });
  await page.goto(`${BASE}/account`, { waitUntil: "networkidle" });
  await page.getByRole("tab", { name: "Load a key file" }).click();
  await page.setInputFiles("[data-testid=load-key] input[type=file]", b.file);
  await page.fill("#load-password", PASSWORD);
  await id(page, "load-key").getByRole("button", { name: "Open" }).click();
  await page.waitForFunction(() => ["ok", "partial", "error"].includes(document.querySelector("[data-testid=balance]")?.getAttribute("data-sync") ?? ""), null, { timeout: 90_000 });
  const out = { state: await id(page, "balance").getAttribute("data-sync"), text: (await id(page, "balance").textContent()) as string, warned: await id(page, "via-site").count(), page };
  return out;
}
type Body = { events?: { notes: string; nullifiers: string[] }[]; total?: number };
const spoil = (j: Body) => ({ ...j, events: j.events?.map((e) => ({ ...e, notes: "0x" + "ab".repeat((e.notes.length - 2) / 2) })) });
const refuse = () => ({ error: { code: -32000, message: "not available" } });
await balance(friend, truth);
const friendNow = await (async () => { await id(friend, "balance").getByRole("button").click(); await friend.waitForTimeout(3000); return ((await id(friend, "balance").first().textContent()) as string).match(/balance([\d.,]+) /)![1]; })();
let t = await liar({ site: (j) => (((j as Body).events) ? spoil(j) : j) });
ok("site changes the envelopes: the balance comes from the chain and is right", t.state === "ok" && t.text.includes(`balance${friendNow} `) && t.warned === 0, t.text.slice(0, 160));
await t.page.close();
t = await liar({ logs: (l) => ({ result: l.map((x) => ({ ...x, data: x.data.slice(0, -80) + "ab".repeat(8) + x.data.slice(-64) })) }) });
ok("RPC changes the envelopes: the page says incomplete", t.state === "partial" && /different lists/.test(t.text), t.text.slice(0, 200));
await picture(t.page, "partial");
await t.page.close();
t = await liar({ logs: (l) => ({ result: l.slice(0, 3) }) });
ok("RPC hides the latest transactions: the page says how many are missing", t.state === "partial" && /The contract has \d+ transactions, but only 3/.test(t.text), t.text.slice(0, 200));
await t.page.close();
t = await liar({ logs: refuse });
ok("RPC gives no list: the site's copy is used, with a warning", t.state === "ok" && t.warned === 1 && t.text.includes(`balance${friendNow} `), t.text.slice(0, 120));
await picture(t.page, "via-site");
await t.page.close();
t = await liar({ logs: refuse, site: (j) => { const x = j as Body; return x.events ? { ...x, events: x.events.slice(0, -1), total: (x.total ?? 1) - 1 } : x; } });
ok("RPC gives no list and the site hides one: the page says incomplete", t.state === "partial" && /but only/.test(t.text), t.text.slice(0, 200));
await t.page.close();
let refused = 0;
t = await liar({ logs: (l) => (l.length > 2 ? (refused++, { error: { code: -32000, message: "logs matched by query exceeds limit of 10000" } }) : { result: l }) });
ok("RPC refuses every search with more than 2 logs: the range is split and the balance is right", refused > 0 && t.state === "ok" && t.warned === 0 && t.text.includes(`balance${friendNow} `), `${refused} refusals`);
await t.page.close();

// ------------------------------------------------------------------ the official RPC is out of reach; the others serve no logs
t = await liar({ logs: () => ({ error: { code: 35, message: "ranges over 100 blocks are not supported on free plan" } }) });
{
  const p = t.page;
  const heldBefore = await view(POOL, POOL_ABI, "held");
  await go(p, "/withdraw");
  await connect(p);
  await p.fill("#amount", "1");
  await p.fill("#to", FRESH.toLowerCase());
  await id(p, "go").click();
  await id(p, "job-record").waitFor({ timeout: 90_000 });
  ok("no RPC gives the list: a withdrawal still works through this site's copy, with the warning", t.state === "ok" && t.warned === 1 && (await view(POOL, POOL_ABI, "held")) === heldBefore - USD);
  await p.close();
}

// ------------------------------------------------------------------ attacks on every transaction of this run
console.table(seen);
ok("forged proof refused for every transaction", seen.length === 15 && seen.every((s) => PROOF.test(s.forged)));
ok("second use refused for every transaction", seen.every((s) => s.again === "AlreadySpent"));
ok("a copied withdrawal cannot be sent to another wallet", seen.filter((s) => s.fn === "withdraw").every((s) => PROOF.test(s.redirected ?? "")));

// ------------------------------------------------------------------ what left the browser
const secrets: Record<string, string> = { password: PASSWORD, memo: MEMO, "csv memo": "October, design", "team address": a.address, "friend address": b.address, "a payee": others[3], "key file": JSON.parse(readFileSync(a.file, "utf8")).data.slice(2, 40), "receipt number": r.blinding.slice(2, 40) };
const leaks = Object.entries(secrets).filter(([, v]) => requests.some((q) => (q.url + decodeURIComponent(q.url.replace(/%(?![0-9a-f]{2})/gi, "")) + q.body).toLowerCase().includes(v.toLowerCase()))).map(([k]) => k);
ok(`none of ${requests.length} requests carries a password, address, memo, file or key`, leaks.length === 0, leaks.join(", "));
const siteBodies = requests.filter((q) => q.url.startsWith(BASE) && q.body.toLowerCase().includes(WALLET.slice(2).toLowerCase()));
ok("no request to the site names the wallet", siteBodies.length === 0, String(siteBodies.length));
const hosts = [...new Set(requests.filter((q) => q.url.startsWith("http")).map((q) => new URL(q.url).host))];
ok("only the site and the local chain were contacted", hosts.every((h) => [new URL(BASE).host, "127.0.0.1:7621", "localhost:7621"].includes(h)), hosts.join(", "));

// ------------------------------------------------------------------ sizes
const PATHS = ["/", "/account", "/deposit", "/send", "/payout", "/withdraw", "/receipt", "/how-it-works", "/limits", "/evidence", "/roadmap", "/token", "/developers", "/token-list", "/terms", "/privacy", "/no-such-page"];
const wide: string[] = [];
const silent: string[] = [];
for (const w of [320, 360, 390, 768, 1024, 1280, 1440]) {
  await team.setViewportSize({ width: w, height: 900 });
  for (const path of PATHS) {
    await team.goto(BASE + path, { waitUntil: "load" });
    if (["/deposit", "/send", "/payout", "/withdraw"].includes(path)) await unlock(team);
    const sw = await team.evaluate(() => document.documentElement.scrollWidth);
    if (sw > w) wide.push(`${path}@${w}=${sw}`);
    if (["/account", "/deposit", "/send", "/payout", "/withdraw", "/receipt"].includes(path) && !(await id(team, "status-line").isVisible())) silent.push(path);
  }
}
ok(`no sideways scroll on ${PATHS.length} pages from 320 to 1440, with a wallet connected`, wide.length === 0, wide.join(" "));
ok("every action page says early mainnet and no review", silent.length === 0, silent.join(" "));
const real = troubles.filter((t) => !/no-such-page/.test(t));
ok("no page error and no console error", real.length === 0, real.slice(0, 6).join("\n"));
console.log("gas per deployment", Object.fromEntries(Object.entries(gasOf).filter(([k]) => k)));
await browser.close();
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
