#!/usr/bin/env node
// Writes a Blockscout verification kit: one standard JSON input per contract, VERIFY.txt, and after deployment the constructor arguments.
//   node scripts/explorer-kit.mjs --out <dir> [--deployed <file.json, the list verify-deployment reads>]
// Each JSON comes from the forge build info, reduced to the files that contract needs, with the library addresses filled in.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const arg = (n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : "");
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const out = `${(arg("--out") || here("../explorer")).replace(/\/$/, "")}/`;
const deployed = arg("--deployed") ? JSON.parse(readFileSync(arg("--deployed"), "utf8")) : null;
mkdirSync(out, { recursive: true });
const FORGE = process.env.FORGE ?? "forge";
const V = "src/verifiers/NooduTransferVerifier.sol";
const W = "src/verifiers/NooduPayoutVerifier.sol";
const P = "../node_modules/poseidon-solidity/PoseidonT3.sol";
const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168"; // the token of the pool, not ours
const LIST = [["PoseidonT3", P], ["RelationsLib", V], ["ZKTranscriptLib", V], ["NooduTransferVerifier", V], ["NooduPayoutVerifier", W], ["NooduPool", "src/NooduPool.sol"]];
const lines = ["NOODU verification kit (Robinhood Chain 4663) for Blockscout", "Compiler: v0.8.30+commit.73712a01, optimizer enabled, 200 runs, EVM version cancun, metadata bytecodeHash none, no CBOR", "Constructor arguments: only NooduPool has any", ""];
for (const [name, file] of LIST) {
  const text = execFileSync(FORGE, ["verify-contract", "--show-standard-json-input", "0x0000000000000000000000000000000000000001", `${file}:${name}`], { cwd: here("../contracts"), maxBuffer: 64 << 20 }).toString();
  const input = JSON.parse(text.slice(text.indexOf("{")));
  const key = Object.keys(input.sources).find((k) => k.endsWith(file.replace(/^(\.\.\/)+/, "")));
  if (!key) throw new Error(`${name}: ${file} is not in the compiler input`);
  if (deployed) {
    const libs = {};
    for (const k of Object.keys(input.sources)) {
      if (k.endsWith("PoseidonT3.sol")) libs[k] = { PoseidonT3: deployed.PoseidonT3.address };
      if (/Noodu(Transfer|Payout)Verifier\.sol$/.test(k)) libs[k] = { RelationsLib: deployed.RelationsLib.address, ZKTranscriptLib: deployed.ZKTranscriptLib.address };
    }
    input.settings.libraries = libs;
  }
  writeFileSync(`${out}${name}.json`, JSON.stringify(input, null, 1));
  if (name === "NooduPool" && deployed) writeFileSync(`${out}${name}.args.txt`, [USDG, deployed.NooduTransferVerifier.address, deployed.NooduPayoutVerifier.address].map((a) => a.slice(2).toLowerCase().padStart(64, "0")).join(""));
  lines.push(name, `  Address:              ${deployed ? deployed[name].address : "(after deployment, run again with --deployed)"}`, `  Contract (file:name): ${key}:${name}`, `  Standard JSON input:  ${name}.json`, `  License:              ${/Pool|Poseidon/.test(name) ? "MIT" : "Apache-2.0"}`, `  Constructor args:     ${name === "NooduPool" ? "NooduPool.args.txt" : "none"}`, "");
}
writeFileSync(`${out}VERIFY.txt`, lines.join("\n"));
console.log(`kit written to ${out}`);
