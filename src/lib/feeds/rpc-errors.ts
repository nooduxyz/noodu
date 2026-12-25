/*
 * How an upstream JSON-RPC error becomes an error the site may show. Kept apart from rpc.ts (no server-only import) so it is
 * unit tested. No text from the upstream message is ever returned:
 *   - code 3 (a revert) -> the fixed message "execution reverted" plus the revert data, only when it is whole-byte hex of at
 *     most 4,096 characters (the browser decodes Error(string) and custom-error selectors from it);
 *   - anything else -> the fixed message "RPC refused the request", no data. For eth_sendRawTransaction and eth_estimateGas it
 *     is final (no other endpoint is tried); reads may still try the next endpoint and end with the same fixed message.
 */

export const GENERIC_REFUSAL = "RPC refused the request";
export const REVERTED = "execution reverted";
const HEX_DATA = /^0x([0-9a-fA-F]{2})*$/;

type Ctor<E> = new (message: string, revert?: boolean, data?: string | null, status?: number, final?: boolean) => E;

/** A log search the node refuses because it matches too much. Asking for fewer blocks helps; asking again does not. */
export class TooWide extends Error {
  constructor() {
    super("The range holds too many logs for one request.");
  }
}
/**
 * A public endpoint that serves no log search worth having: none at all, or a few hundred blocks at a time, which is less than a minute
 * of this chain. Seen 25 Dec 2026: "Archive requests require a personal token", "ranges over 100 blocks are not supported on free plan",
 * "Maximum allowed number of requested blocks is 1000". It counts as not available; cutting the range up would never end.
 */
export const servesNoLogs = (message: unknown) => typeof message === "string" && /personal token|archive request|ranges? over \d{1,5} blocks|number of requested blocks is \d{1,5}\b/i.test(message);
/** Seen: "logs matched by query exceeds limit of 10000", "query spans … blocks, but only 10000000 are allowed" (official RPC). */
export function saysTooWide(message: unknown): boolean {
  if (typeof message !== "string" || /too many requests|rate limit/i.test(message) || servesNoLogs(message)) return false;
  return /exceeds? .{0,20}limit|limit exceeded|more than \d+ (results|logs)|too many (logs|results)|block range|ranges? (over|too|is too)|response (size|too large)/i.test(message);
}

export function revertData(data: unknown): string | null {
  return typeof data === "string" && data.length <= 4_096 && HEX_DATA.test(data) ? data : null;
}

export function upstreamError<E>(error: { message?: string; code?: number; data?: unknown }, Err: Ctor<E>, method = ""): E {
  if (error.code === 3) return new Err(REVERTED, true, revertData(error.data), 0, true);
  const final = method === "eth_sendRawTransaction" || method === "eth_estimateGas";
  return new Err(GENERIC_REFUSAL, false, null, 0, final);
}
