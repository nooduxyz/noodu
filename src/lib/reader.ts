import { keccak256, stringToBytes } from "viem";
import { TooWide } from "@/lib/feeds/rpc-errors";
import { decodeTransaction, type PoolEvent, type RawLog } from "@/lib/pool";

/*
 * The list of pool transactions, read from event logs. The browser and the server use the same reader. A public RPC refuses a log
 * search that matches too much (10,000 logs on the official one), so a refused range is cut in half until it passes. Each answered
 * range moves the cursor, and the cursor stays where it is when the work limit is reached or the RPC stops answering, so the next call
 * goes on from there.
 */

/** The official RPC accepts at most 10,000,000 blocks per log request. */
export const LOG_SPAN = 9_000_000;
/** Blocks read again on every visit, because one node behind an RPC can lag behind the one that named the newest block. */
export const OVERLAP = 200;

export type GetLogs = (from: number, to: number) => Promise<RawLog[]>;
const lower = (list: readonly string[]) => list.map((x) => x.toLowerCase());
/** Everything a list could be wrong about, as one line of text. */
const line = (e: PoolEvent) => JSON.stringify([e.group, e.action, e.account.toLowerCase(), e.amount, lower(e.nullifiers), lower(e.commitments), e.notes.toLowerCase()]);

/** The chain now tells another story than before. The list has to be read from the start. */
export class Reordered extends Error {
  constructor() {
    super("The chain changed its list of transactions.");
  }
}

export class PoolLog {
  readonly events: PoolEvent[] = [];
  readonly exits: PoolEvent[] = [];
  /** First block that was not read yet. */
  next: number;
  /** Rough memory use of the list. */
  bytes = 0;
  private span: number;
  private readonly digests: `0x${string}`[] = [];
  private readonly exitNames = new Set<string>();

  constructor(
    readonly start: number,
    readonly maxGroups = 65_536,
    private readonly maxSpan = LOG_SPAN,
  ) {
    this.next = start;
    this.span = maxSpan;
  }

  add(e: PoolEvent): "new" | "old" | "gap" | "changed" {
    if (e.group >= this.maxGroups) {
      const name = e.nullifiers[0].toLowerCase();
      if (this.exitNames.has(name)) return "old";
      this.exitNames.add(name);
      this.exits.push(e);
    } else {
      if (e.group > this.events.length) return "gap";
      if (e.group < this.events.length) return line(this.events[e.group]) === line(e) ? "old" : "changed";
      this.events.push(e);
    }
    this.bytes += e.notes.length + 3_000;
    return "new";
  }

  /** Goes back to the last transaction it is sure of. Reading a block twice is harmless. */
  rewind() {
    this.next = Math.min(this.next, this.events.at(-1)?.block || this.start);
  }

  /** Reads up to block `head`, with at most `work` requests. True when it got there. */
  async read(getLogs: GetLogs, head: number, work = 120, part?: () => boolean | void): Promise<boolean> {
    let at = Math.max(this.start, this.next - OVERLAP);
    while (at <= head) {
      if (work-- <= 0) return false;
      const to = Math.min(head, at + this.span - 1);
      let logs: RawLog[];
      try {
        logs = await getLogs(at, to);
      } catch (e) {
        if (!(e instanceof TooWide)) throw e;
        if (to === at) throw new Error("The RPC refuses even a single block.");
        this.span = Math.max(1, Math.floor((to - at + 1) / 2));
        continue;
      }
      for (const l of logs) {
        const e = decodeTransaction(l);
        const how = e ? this.add(e) : "old";
        if (how === "gap") {
          this.rewind();
          throw new Error("The RPC left out a transaction.");
        }
        if (how === "changed") throw new Reordered();
      }
      at = to + 1;
      this.next = Math.max(this.next, at);
      this.span = Math.min(this.maxSpan, this.span * 2);
      if (part?.() === false) return at > head;
    }
    return true;
  }

  /** One number for the first `count` transactions with everything in them. Equal digests mean equal lists. */
  digest(count = this.events.length): `0x${string}` {
    if (count < 1 || count > this.events.length) return "0x";
    for (let i = this.digests.length; i < count; i++) this.digests.push(keccak256(stringToBytes((this.digests[i - 1] ?? "") + line(this.events[i]))));
    return this.digests[count - 1];
  }

  /** What the contract must hold after these transactions: deposits minus everything paid out. */
  held(): bigint {
    const sum = (list: PoolEvent[]) => list.reduce((s, e) => (e.action === 0 ? s + BigInt(e.amount) : e.action >= 3 ? s - BigInt(e.amount) : s), 0n);
    return sum(this.events) + sum(this.exits);
  }
}

export type ContractState = { count: number; root: string; held: bigint };
/**
 * Compares a list with the contract. The root covers every commitment and the count the length; the money held covers public amounts
 * and exits. None of them covers the encrypted notes and the nullifiers: those are compared by digest between two sources.
 */
export function compare(log: PoolLog, root: string, c: ContractState): "same" | "short" | "ahead" | "different" {
  if (log.events.length < c.count) return "short";
  if (log.events.length > c.count) return "ahead";
  return root === c.root && log.held() === c.held ? "same" : "different";
}

/**
 * The list in memory and how far it can be trusted. A list that was contradicted is never read on: the next reading, from whichever
 * source, starts with an empty one. The doubt ends only when a reading that began after it is complete.
 */
export class Memory {
  log: PoolLog;
  /** True while a part of the list was only seen on this site's server. */
  viaSite = false;
  doubted = false;
  private fresh = true;

  constructor(
    private readonly make: () => PoolLog,
    private readonly changed: () => void,
  ) {
    this.log = make();
  }

  doubt() {
    this.doubted = true;
    this.fresh = false;
  }
  /** The list to read on from an RPC. It is not in use until `use`, when it is another one. */
  forChain = () => (this.viaSite || (this.doubted && !this.fresh) ? this.make() : this.log);
  /** The list to read on from this site's copy. */
  forSite() {
    if (this.doubted && !this.fresh) this.use(this.make(), true);
    this.viaSite = true;
    return this.log;
  }
  /** Takes another list, and everything worked out from the old one goes with it. */
  use(next: PoolLog, viaSite: boolean) {
    if (next === this.log) return;
    this.log = next;
    this.viaSite = viaSite;
    this.fresh = true;
    this.changed();
  }
  /** A whole reading fits the contract and no other source contradicts it. */
  complete() {
    if (this.fresh) this.doubted = false;
  }
}
