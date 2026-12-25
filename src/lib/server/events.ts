import "server-only";
import { DEPLOY_BLOCK, POOL_ADDRESS, RULES, poolLive } from "@/config/contracts";
import { rpc } from "@/lib/feeds/rpc";
import type { PoolEvent, RawLog } from "@/lib/pool";
import { PoolLog, Reordered } from "@/lib/reader";
import { publicError } from "@/lib/server/public-error";

/*
 * This site's copy of the public list of pool transactions, kept in memory and extended from the chain. Every visitor gets the same
 * pages, so asking for them says nothing about who is who. Browsers read the list from a public RPC themselves and use this copy to
 * compare (digest), or as a second way when that RPC does not answer (pages).
 */
export const PAGE = 100;
const TTL = 3_000;
/** Beyond this the server stops keeping events. Browsers read the chain themselves anyway. */
const MAX_BYTES = 60 * 1024 * 1024;
const MAX_ANSWER = 12_000_000;
/** Log requests per visit of the chain. A crowded pool takes several visits, each going on where the last one stopped. */
const WORK = 12;

let log = new PoolLog(DEPLOY_BLOCK, RULES.maxGroups);
let readAt = 0;
let behind = true;
let failed: string | null = null;
let running: Promise<void> | null = null;

const logs = (a: number, b: number) => rpc<RawLog[]>("eth_getLogs", [{ address: POOL_ADDRESS, fromBlock: `0x${a.toString(16)}`, toBlock: `0x${b.toString(16)}` }], MAX_ANSWER);

async function extend() {
  try {
    if (log.bytes < MAX_BYTES) behind = !(await log.read(logs, Number(BigInt(await rpc<string>("eth_blockNumber", []))), WORK, () => log.bytes < MAX_BYTES));
    failed = null;
    readAt = Date.now();
  } catch (e) {
    if (e instanceof Reordered) log = new PoolLog(DEPLOY_BLOCK, RULES.maxGroups);
    behind = true;
    failed = publicError("events", e);
  }
}

async function fresh() {
  if (Date.now() - readAt <= TTL && !behind) return;
  running ??= extend().finally(() => (running = null));
  await running;
}

export type EventPage = { deployed: boolean; pool: string; page: number; total: number; events: PoolEvent[]; exits: PoolEvent[]; behind: boolean; error?: string };

export async function eventPage(page: number): Promise<EventPage> {
  if (!poolLive()) return { deployed: false, pool: "", page, total: 0, events: [], exits: [], behind: false };
  await fresh();
  const total = log.events.length;
  return { deployed: true, pool: POOL_ADDRESS, page, total, events: log.events.slice(page * PAGE, (page + 1) * PAGE), exits: (page + 1) * PAGE >= total ? log.exits : [], behind, ...(failed ? { error: failed } : {}) };
}

/** Digest of the first `count` transactions, or of all when there are fewer here. */
export async function eventDigest(count: number) {
  if (!poolLive()) return { count: 0, digest: "0x" };
  if (count > log.events.length) await fresh();
  const n = Math.min(count, log.events.length);
  return { count: n, digest: log.digest(n) };
}

/** Public totals, for pages. */
export async function poolTotals() {
  const first = await eventPage(0);
  const all = [...log.events, ...log.exits];
  const count = (a: number) => all.filter((e) => e.action === a).length;
  return { deployed: first.deployed, error: first.error ?? null, transactions: all.length, deposits: count(0), sends: count(1), payouts: count(2), withdrawals: count(3) + count(4), depositors: new Set(all.filter((e) => e.action === 0).map((e) => e.account)).size };
}
