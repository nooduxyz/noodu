import { CHAIN } from "@/config/brand";
import { showAmount } from "@/lib/amount";
import type { PoolEvent } from "@/lib/pool";
import { hex32, isField } from "@/lib/zk/field";
import { commitmentOf } from "@/lib/zk/hash";
import { decodeAddress, type Keys } from "@/lib/zk/keys";
import { MAX_AMOUNT, type Note } from "@/lib/zk/note";

/*
 * A receipt opens exactly one note to whoever holds the file: the address, the amount and the random number inside its commitment.
 * Anyone can hash them and look the result up on chain. Without the key of the address it gives no power to spend. The commitment covers the owner half of the
 * address and the amount. It does not cover the memo or the reading half of the address, and the page says so.
 */
export type Receipt = { format: "noodu-receipt"; version: 1; chainId: number; pool: string; address: string; amount: string; memo: string; blinding: string; commitment: string };

export function makeReceipt(o: { pool: string; address: string; amount: bigint; memo: string; blinding: bigint; commitment: bigint }): Receipt {
  return { format: "noodu-receipt", version: 1, chainId: CHAIN.id, pool: o.pool.toLowerCase(), address: o.address, amount: o.amount.toString(), memo: o.memo, blinding: hex32(o.blinding), commitment: hex32(o.commitment) };
}

export type Checked = { ok: true; receipt: Receipt; amount: string } | { ok: false; why: string };

/** Everything that can be checked without the chain. */
export function checkReceipt(text: string, pool: string): Checked {
  const no = (why: string): Checked => ({ ok: false, why });
  let r: Receipt;
  try {
    r = JSON.parse(text) as Receipt;
  } catch {
    return no("This is not a receipt file.");
  }
  if (!r || typeof r !== "object" || r.format !== "noodu-receipt" || r.version !== 1) return no("This is not a receipt file.");
  if (r.chainId !== CHAIN.id) return no("The receipt is for another network.");
  if (typeof r.pool !== "string" || r.pool.toLowerCase() !== pool.toLowerCase()) return no("The receipt is for another pool.");
  const to = typeof r.address === "string" ? decodeAddress(r.address) : null;
  const hex = (v: unknown): v is `0x${string}` => typeof v === "string" && /^0x[0-9a-f]{64}$/.test(v);
  if (!to || !hex(r.blinding) || !hex(r.commitment) || typeof r.amount !== "string" || !/^\d{1,20}$/.test(r.amount)) return no("The receipt is damaged.");
  const amount = BigInt(r.amount);
  const blinding = BigInt(r.blinding);
  if (amount > MAX_AMOUNT || !isField(blinding)) return no("The receipt is damaged.");
  if (hex32(commitmentOf(amount, to.owner, blinding)) !== r.commitment) return no("The address and amount in this file do not produce its commitment. Something in it was changed.");
  return { ok: true, receipt: { ...r, memo: typeof r.memo === "string" ? r.memo.slice(0, 64) : "" }, amount: showAmount(amount) };
}

export const findCommitment = (events: readonly PoolEvent[], commitment: string) => events.find((e) => e.commitments.some((c) => c.toLowerCase() === commitment.toLowerCase())) ?? null;

/**
 * The note behind a receipt, for the key that owns it. The encrypted envelope on chain is written by the sender, who can fill it with
 * anything, and then the receiver's browser finds nothing. Amount and random number are all the key needs besides itself. Null when the
 * commitment is not one of this key: the address in the file does not decide that.
 */
export function noteFromReceipt(r: Receipt, keys: Keys): (Note & { commitment: bigint }) | null {
  const [amount, blinding, commitment] = [BigInt(r.amount), BigInt(r.blinding), BigInt(r.commitment)];
  if (amount <= 0n || commitmentOf(amount, keys.address.owner, blinding) !== commitment) return null;
  return { amount, owner: keys.address.owner, blinding, memo: r.memo, commitment };
}
