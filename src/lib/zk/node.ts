import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { BackendType, Barretenberg } from "@aztec/bb.js";
import { Noir } from "@noir-lang/noir_js";
import { proveWith, type CircuitFiles } from "@/lib/zk/prove";
import type { Built, CircuitName } from "@/lib/zk/transaction";

/* The same prover for Node: tests, fixtures and the end-to-end script. The site uses worker.ts. */
const file = (f: string) => readFileSync(new URL(`../../../public/zk/${f}`, import.meta.url));

export function circuitFiles(name: CircuitName): CircuitFiles {
  const json = JSON.parse(file(`${name}.json`).toString());
  return { json, bytecode: new Uint8Array(gunzipSync(Buffer.from(json.bytecode, "base64"))), vk: new Uint8Array(file(`${name}.vk`)) };
}

export async function nodeProver(o: { threads?: number; wasm?: boolean } = {}) {
  const api = await Barretenberg.new({ threads: o.threads ?? 4, skipSrsInit: true, ...(o.wasm ? { backend: BackendType.Wasm } : {}) });
  if (o.wasm) {
    const points = new Uint8Array(file("crs.bin"));
    await api.srsInitSrs({ pointsBuf: points, numPoints: points.length / 32, g2Point: new Uint8Array(file("g2.bin")) });
  }
  const cache = new Map<CircuitName, CircuitFiles>();
  return {
    api,
    async prove(b: Built): Promise<`0x${string}`> {
      if (!cache.has(b.circuit)) cache.set(b.circuit, circuitFiles(b.circuit));
      const c = cache.get(b.circuit)!;
      const { witness } = await new Noir(c.json).execute(b.witness as never);
      const { proof } = await proveWith(api, c, new Uint8Array(gunzipSync(witness)));
      return `0x${Buffer.from(proof).toString("hex")}`;
    },
    close: () => api.destroy(),
  };
}
