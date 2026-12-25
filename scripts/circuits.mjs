#!/usr/bin/env node
// Builds everything that comes out of circuits/: needs nargo 1.0.0-beta.22 (NARGO=/path/to/nargo) and the pinned @aztec/bb.js.
//   public/zk/<name>.json      bytecode and ABI of each circuit (no debug symbols)
//   public/zk/<name>.vk        its verification key
//   public/zk/crs.bin          the first 2^17 points of the universal setup, 32 bytes each; g2.bin is its second part
//   public/zk/bb*.wasm.gz      the prover itself, copied from @aztec/bb.js (one with threads, one without)
//   src/lib/zk/files.json      size and sha256 of each file; the browser checks them before use
//   contracts/src/verifiers/*  the Solidity verifiers written by bb.js, with only the contract name changed
//   node scripts/circuits.mjs           write
//   node scripts/circuits.mjs --check   write nothing; exit 1 if anything differs
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { Barretenberg } from "@aztec/bb.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const NARGO = process.env.NARGO ?? "nargo";
const NAMES = ["transfer", "payout"];
// bb.js takes the compressed points in pieces of 4 MiB and compares each with a hash it carries.
const POINTS = 2 ** 17;
// Where bb.js itself downloads the setup. A range request returns only the part these circuits need.
const CRS = "https://crs.aztec-cdn.foundation";
export const SETTINGS = { ipaAccumulation: false, oracleHashType: "keccak", disableZk: false, optimizedSolidityVerifier: false };
const sha = (b) => createHash("sha256").update(b).digest("hex");

execFileSync(NARGO, ["compile", "--force"], { cwd: `${root}circuits`, stdio: "inherit" });
const api = await Barretenberg.new({ threads: 4 });
const out = {};
const sol = {};
const facts = {};
for (const name of NAMES) {
  const full = JSON.parse(readFileSync(`${root}circuits/target/${name}.json`, "utf8"));
  out[`${name}.json`] = Buffer.from(JSON.stringify({ noir_version: full.noir_version, abi: full.abi, bytecode: full.bytecode }));
  const bytecode = new Uint8Array(gunzipSync(Buffer.from(full.bytecode, "base64")));
  const { bytes } = await api.circuitComputeVk({ circuit: { name, bytecode }, settings: SETTINGS });
  out[`${name}.vk`] = Buffer.from(bytes);
  const stats = await api.circuitStats({ circuit: { name, bytecode, verificationKey: new Uint8Array() }, includeGatesPerOpcode: false, settings: SETTINGS });
  facts[name] = { gates: Number(stats.numGates), dyadic: Number(stats.numGatesDyadic) };
  const { solidityCode } = await api.circuitWriteSolidityVerifier({ verificationKey: bytes, settings: SETTINGS });
  const contract = name === "transfer" ? "NooduTransferVerifier" : "NooduPayoutVerifier";
  sol[`${contract}.sol`] = solidityCode.replace(/contract HonkVerifier\b/, `contract ${contract}`);
}
await api.destroy();
console.log(facts);

const have = `${root}public/zk/`;
for (const [file, path, range] of [["crs.bin", "g1_compressed.dat", POINTS * 32], ["g2.bin", "g2.dat", 0]]) {
  if (existsSync(have + file)) out[file] = readFileSync(have + file);
  else {
    const r = await fetch(`${CRS}/${path}`, range ? { headers: { range: `bytes=0-${range - 1}` } } : {});
    if (!r.ok) throw new Error(`setup download failed: ${r.status} ${path}`);
    out[file] = Buffer.from(await r.arrayBuffer());
  }
}
if (out["crs.bin"].length !== POINTS * 32 || out["g2.bin"].length !== 128) throw new Error("unexpected setup size");
// The browser build of bb.js carries both programs as base64 text. Served as files, they can be cached and checked.
for (const [from, to] of [["barretenberg", "bb.wasm.gz"], ["barretenberg-threads", "bb-threads.wasm.gz"]]) {
  const js = readFileSync(`${root}node_modules/@aztec/bb.js/dest/browser/barretenberg_wasm/fetch_code/browser/${from}.js`, "utf8");
  const data = js.match(/base64,([A-Za-z0-9+/=]+)/);
  if (!data) throw new Error(`no program found in ${from}.js`);
  out[to] = Buffer.from(data[1], "base64");
}

const manifest = JSON.stringify({ circuits: facts, files: Object.fromEntries(Object.entries(out).map(([f, b]) => [f, { bytes: b.length, sha256: sha(b) }])) }, null, 1) + "\n";
const all = [...Object.entries(out).map(([f, b]) => [`public/zk/${f}`, b]), ...Object.entries(sol).map(([f, s]) => [`contracts/src/verifiers/${f}`, Buffer.from(s)]), ["src/lib/zk/files.json", Buffer.from(manifest)]];
let bad = 0;
if (process.argv.includes("--check")) {
  for (const [f, b] of all) {
    const same = existsSync(root + f) && readFileSync(root + f).equals(b);
    if (!same) bad++;
    console.log(`${same ? "PASS" : "FAIL"} ${f}`);
  }
} else {
  for (const d of ["public/zk", "contracts/src/verifiers", "src/lib/zk"]) mkdirSync(root + d, { recursive: true });
  for (const [f, b] of all) writeFileSync(root + f, b);
  for (const [f, b] of all) console.log(`${f}  ${b.length}`);
}
process.exit(bad ? 1 : 0);
