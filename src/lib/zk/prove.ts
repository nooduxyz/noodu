import type { Barretenberg } from "@aztec/bb.js";
import type { CompiledCircuit } from "@noir-lang/noir_js";

/* One proof with the pinned settings: UltraHonk with zero knowledge and a Keccak transcript, the form the contracts verify. */
export const SETTINGS = { ipaAccumulation: false, oracleHashType: "keccak", disableZk: false, optimizedSolidityVerifier: false } as const;

export type CircuitFiles = { json: CompiledCircuit; bytecode: Uint8Array; vk: Uint8Array };

export function flat(fields: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(fields.length * 32);
  fields.forEach((f, i) => out.set(f, i * 32));
  return out;
}

export async function gunzip(b: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function proveWith(api: Barretenberg, c: CircuitFiles, witness: Uint8Array): Promise<{ proof: Uint8Array; publicInputs: Uint8Array[] }> {
  const circuit = { name: "noodu", bytecode: c.bytecode, verificationKey: c.vk };
  const { proof, publicInputs } = await api.circuitProve({ witness, circuit, settings: SETTINGS });
  // Checked here first, so a broken proof never reaches the wallet.
  const { verified } = await api.circuitVerify({ verificationKey: c.vk, publicInputs, proof, settings: SETTINGS });
  if (!verified) throw new Error("The proof did not check out on this device. Nothing was sent.");
  return { proof: flat(proof), publicInputs };
}
