#!/usr/bin/env node
// Copies ABIs and creation code from the forge build (contracts/out) into src/lib/contracts/ for the site, the
// end-to-end script and verify-deployment, and prints a sha256 per contract. Library addresses stay as __$…$__ placeholders.
//   node scripts/contracts-artifacts.mjs            write
//   node scripts/contracts-artifacts.mjs --check    write nothing; exit 1 if the committed files differ from the build
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const read = (file, name) => JSON.parse(readFileSync(`${root}contracts/out/${file}/${name}.json`, "utf8"));
/** Deployment order. `links` maps the placeholder of a library to its name in this list. */
const LIST = [
  ["PoseidonT3", "PoseidonT3.sol"],
  ["RelationsLib", "NooduTransferVerifier.sol"],
  ["ZKTranscriptLib", "NooduTransferVerifier.sol"],
  ["NooduTransferVerifier", "NooduTransferVerifier.sol"],
  ["NooduPayoutVerifier", "NooduPayoutVerifier.sol"],
  ["NooduPool", "NooduPool.sol"],
];
const code = [];
for (const [name, file] of LIST) {
  const j = read(file, name);
  const links = {};
  for (const libs of Object.values(j.bytecode.linkReferences)) for (const [lib, places] of Object.entries(libs)) links[j.bytecode.object.slice(2 + places[0].start * 2, 2 + places[0].start * 2 + 40)] = lib;
  code.push({ name, bytecode: j.bytecode.object, links, sha256: createHash("sha256").update(j.bytecode.object).digest("hex") });
}
// The payout verifier brings its own copy of the two libraries. Stop if they are not the same code, because they are deployed once.
for (const lib of ["RelationsLib", "ZKTranscriptLib"]) if (read("NooduPayoutVerifier.sol", lib).bytecode.object !== read("NooduTransferVerifier.sol", lib).bytecode.object) throw new Error(`${lib} differs between the verifiers`);

const files = {
  "pool-abi.json": JSON.stringify(read("NooduPool.sol", "NooduPool").abi) + "\n",
  "creation.json": JSON.stringify(code) + "\n",
};
const dir = `${root}src/lib/contracts/`;
mkdirSync(dir, { recursive: true });
let bad = 0;
for (const [f, body] of Object.entries(files)) {
  if (!process.argv.includes("--check")) writeFileSync(dir + f, body);
  else {
    let same = false;
    try {
      same = readFileSync(dir + f, "utf8") === body;
    } catch {}
    if (!same) bad++;
    console.log(`${same ? "PASS" : "FAIL"} src/lib/contracts/${f}`);
  }
}
for (const c of code) console.log(`${c.name.padEnd(22)} ${String(c.bytecode.length / 2 - 1).padStart(6)} bytes  sha256 ${c.sha256}`);
process.exit(bad ? 1 : 0);
