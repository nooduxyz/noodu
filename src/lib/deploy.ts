import { encodeAbiParameters } from "viem";
import { USDG } from "@/config/contracts";

/* Creation input of each contract, with library addresses filled in. Used by verify-deployment, the end-to-end run and tests. */
export type Creation = { name: string; bytecode: string; links: Record<string, string>; sha256: string };
export type Addresses = Record<string, string>;

export const missingFor = (c: Creation, at: Addresses) => [...Object.values(c.links), ...(c.name === "NooduPool" ? ["NooduTransferVerifier", "NooduPayoutVerifier"] : [])].filter((n) => !at[n]);

export function creationInput(c: Creation, at: Addresses): `0x${string}` {
  const missing = missingFor(c, at);
  if (missing.length) throw new Error(`${c.name} needs ${missing.join(", ")} first.`);
  let code = c.bytecode;
  for (const [placeholder, lib] of Object.entries(c.links)) code = code.replaceAll(placeholder, at[lib].slice(2).toLowerCase());
  if (!/^0x[0-9a-f]+$/i.test(code)) throw new Error(`${c.name} still has an open link.`);
  if (c.name !== "NooduPool") return code as `0x${string}`;
  const args = encodeAbiParameters([{ type: "address" }, { type: "address" }, { type: "address" }], [USDG, at.NooduTransferVerifier, at.NooduPayoutVerifier].map((a) => a.toLowerCase()) as [`0x${string}`, `0x${string}`, `0x${string}`]);
  return `${code}${args.slice(2)}` as `0x${string}`;
}
