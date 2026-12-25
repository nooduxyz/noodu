// Checks a NOODU deployment against this repository, using only the chain:
//   npx tsx scripts/verify-deployment.mts [file.json]      (default: contracts/deployed.json, the pool this site uses)
// The file lists the six contracts: { "PoseidonT3": { "address": "0x…", "tx": "0x…" }, … } with all six names.
// 1. chain id is 4663;
// 2. each creation transaction carries this repository's creation code with the listed library addresses filled in, and for the pool
//    exactly USDG and the listed verifiers; its receipt created the listed address;
// 3. the code at each address is what that input produces (eth_call of the same input);
// 4. the pool answers with USDG and the listed verifiers, and with the limits of the site.
// RPC: VERIFY_RPC_URL if set, otherwise the official RPC resolved over DNS-over-HTTPS. Exit code 0 only if all pass.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { decodeFunctionResult, encodeFunctionData } from "viem";
import { RULES, USDG } from "../src/config/contracts";
import creation from "../src/lib/contracts/creation.json";
import { creationInput, type Creation } from "../src/lib/deploy";
import { POOL_ABI } from "../src/lib/pool";
import { rpc as official } from "./rhrpc.mjs";

const URL_ = process.env.VERIFY_RPC_URL;
const rpc: (method: string, params?: unknown[]) => Promise<never> = URL_
  ? async (method, params = []) => {
      const r = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json());
      if (r.error) throw new Error(`${method}: the RPC refused the request`);
      return r.result as never;
    }
  : (official as never);

const LIST = creation as unknown as Creation[];
let given: Record<string, { address: string; tx: string }>;
try {
  given = JSON.parse(readFileSync(process.argv[2] ?? new URL("../contracts/deployed.json", import.meta.url), "utf8"));
  for (const c of LIST) if (!/^0x[0-9a-fA-F]{40}$/.test(given[c.name].address) || !/^0x[0-9a-fA-F]{64}$/.test(given[c.name].tx)) throw new Error(c.name);
} catch (e) {
  console.error(`usage: npx tsx scripts/verify-deployment.mts [file.json]   (${e instanceof Error ? e.message : e})`);
  process.exit(2);
}
let fails = 0;
const check = (name: string, cond: boolean, detail = "") => {
  if (!cond) fails++;
  console.log(`${cond ? "PASS" : "FAIL"} ${name}${detail ? `  (${detail})` : ""}`);
};
const at = Object.fromEntries(LIST.map((c) => [c.name, given[c.name].address.toLowerCase()]));
check("chain id is 4663", Number(BigInt(await rpc("eth_chainId"))) === 4663);
for (const c of LIST) {
  check(`${c.name}: creation code in this repository matches its sha256`, createHash("sha256").update(c.bytecode).digest("hex") === c.sha256);
  const input = creationInput(c, at).toLowerCase();
  const tx = (await rpc("eth_getTransactionByHash", [given[c.name].tx])) as { input: string } | null;
  const receipt = (await rpc("eth_getTransactionReceipt", [given[c.name].tx])) as { status: string; contractAddress: string } | null;
  check(`${c.name}: the transaction created the listed address`, receipt?.status === "0x1" && receipt.contractAddress?.toLowerCase() === at[c.name]);
  check(`${c.name}: with exactly this creation input`, tx?.input.toLowerCase() === input);
  const code = String(await rpc("eth_getCode", [at[c.name], "latest"])).toLowerCase();
  // A library writes its own address into its code when it is created, so that part is compared without it.
  const expected = String(await rpc("eth_call", [{ data: input }, "latest"])).toLowerCase();
  const plain = (v: string) => (/^0x73[0-9a-f]{40}3014/.test(v) ? `0x73${"0".repeat(40)}${v.slice(44)}` : v);
  check(`${c.name}: the code on chain is what this input produces`, code.length > 2 && plain(code) === plain(expected), `${(code.length - 2) / 2} bytes`);
}
const read = async (fn: string) => decodeFunctionResult({ abi: POOL_ABI, functionName: fn, data: (await rpc("eth_call", [{ to: at.NooduPool, data: encodeFunctionData({ abi: POOL_ABI, functionName: fn } as never) }, "latest"])) as `0x${string}` } as never) as unknown;
for (const [fn, want] of [["token", USDG.toLowerCase()], ["transferVerifier", at.NooduTransferVerifier], ["payoutVerifier", at.NooduPayoutVerifier]] as const) check(`pool.${fn}()`, String(await read(fn)).toLowerCase() === want);
const token = async (data: string) => String(await rpc("eth_call", [{ to: USDG, data }, "latest"]));
check("the token calls itself USDG and has 6 decimals", Buffer.from((await token("0x95d89b41")).slice(2), "hex").includes("USDG") && BigInt(await token("0x313ce567")) === 6n);
check("pool limits are the ones on the site", (await read("MAX_DEPOSIT")) === RULES.maxDeposit && (await read("MAX_HELD")) === RULES.maxHeld && Number(await read("MAX_GROUPS")) === RULES.maxGroups);
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
process.exit(fails ? 1 : 0);
