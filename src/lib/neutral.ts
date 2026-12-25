import { toFunctionSelector, type AbiFunction } from "viem";
import { POOL_ABI } from "@/lib/pool";

/*
 * Which chain reads may pass through this site's own server. A read is neutral when it is the same for every visitor: block, fee and
 * the public counters of the pool. Everything that names a wallet, a note or a transaction (balances, approvals, gas estimates,
 * receipts, "is this nullifier spent") goes from the browser straight to a public RPC. The browser (client.ts) and the relay
 * (relay.ts) both use this one rule, so a mistake in one is refused by the other.
 */
const NEUTRAL_FUNCTIONS = ["root", "groupCount", "held", "token", "transferVerifier", "payoutVerifier", "MAX_DEPOSIT", "MAX_HELD", "MAX_GROUPS"];
export const NEUTRAL_SELECTORS = new Set(POOL_ABI.filter((x): x is AbiFunction => x.type === "function" && NEUTRAL_FUNCTIONS.includes(x.name)).map((x) => toFunctionSelector(x)));
const NEUTRAL_METHODS = new Set(["eth_blockNumber", "eth_chainId", "eth_gasPrice", "eth_getBlockByNumber"]);
const CALL_FIELDS = new Set(["to", "data", "gas"]);

export function isNeutral(call: { method: string; params?: unknown[] }, pool: string): boolean {
  if (NEUTRAL_METHODS.has(call.method)) return true;
  if (call.method !== "eth_call") return false;
  const tx = call.params?.[0] as Record<string, unknown> | undefined;
  if (!tx || typeof tx !== "object" || Object.keys(tx).some((k) => !CALL_FIELDS.has(k))) return false; // "from" names a wallet
  // None of these functions takes an argument, so the call data is the selector and nothing else.
  return pool !== "" && String(tx.to).toLowerCase() === pool.toLowerCase() && typeof tx.data === "string" && NEUTRAL_SELECTORS.has(tx.data.toLowerCase() as `0x${string}`);
}
