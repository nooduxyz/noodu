import { decodeEventLog, encodeEventTopics, parseAbi, type Abi } from "viem";
import poolJson from "@/lib/contracts/pool-abi.json";
import { ENVELOPE_BYTES } from "@/lib/zk/note";

export const POOL_ABI = poolJson as unknown as Abi;
/** What the app uses of USDG, with the refusals the real token gives (seen on a fork of the chain). */
export const TOKEN_ABI: Abi = parseAbi([
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 value) returns (bool)",
  "function transfer(address to, uint256 value) returns (bool)",
  "error ContractPaused()",
  "error AddressFrozen()",
  "error InsufficientFunds()",
  "error InsufficientAllowance()",
]);
export const ACTION_NAMES = ["Deposit", "Send", "Payout", "Withdrawal", "Exit"] as const;

/** One pool transaction, exactly as the chain shows it to everybody. */
export type PoolEvent = {
  /** Place in the tree. An exit adds no notes. */
  group: number;
  action: number;
  account: string;
  amount: string;
  nullifiers: string[];
  commitments: string[];
  notes: string;
  block: number;
  tx: string;
  /** The endpoint that supplied it: the address of an RPC, or "site" for this site's copy. */
  from?: string;
};

export const TRANSACTION_TOPIC = encodeEventTopics({ abi: POOL_ABI, eventName: "Transaction" })[0] as `0x${string}`;
export type RawLog = { address: string; topics: string[]; data: string; blockNumber?: string; transactionHash?: string; from?: string };

export function decodeTransaction(log: RawLog): PoolEvent | null {
  if (log.topics[0]?.toLowerCase() !== TRANSACTION_TOPIC) return null;
  const { args } = decodeEventLog({ abi: POOL_ABI, topics: log.topics as [`0x${string}`], data: log.data as `0x${string}` }) as unknown as {
    args: { group: bigint; action: number; account: string; amount: bigint; nullifiers: string[]; commitments: string[]; notes: string };
  };
  return {
    group: Number(args.group),
    action: Number(args.action),
    account: args.account.toLowerCase(),
    amount: args.amount.toString(),
    nullifiers: [...args.nullifiers],
    commitments: [...args.commitments],
    notes: args.notes,
    block: log.blockNumber ? Number(BigInt(log.blockNumber)) : 0,
    tx: log.transactionHash ?? "",
    ...(log.from ? { from: log.from } : {}),
  };
}

export function envelopeAt(notes: string, i: number): Uint8Array {
  const from = 2 + i * ENVELOPE_BYTES * 2;
  const hex = notes.slice(from, from + ENVELOPE_BYTES * 2);
  const out = new Uint8Array(hex.length / 2);
  for (let k = 0; k < out.length; k++) out[k] = Number.parseInt(hex.slice(k * 2, k * 2 + 2), 16);
  return out;
}
