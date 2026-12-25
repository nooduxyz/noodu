import { CHAIN } from "@/config/brand";

/*
 * Read endpoints for Robinhood Chain: the configured RPC (ROBINHOOD_RPC_URL / NEXT_PUBLIC_ROBINHOOD_RPC_URL) first, then the
 * public ones. A local anvil URL is used alone, never mixed with answers of the public network.
 */
const PUBLIC = [CHAIN.publicRpc, ...CHAIN.fallbackRpcs];

export const isLocal = (url: string) => /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/.test(url);

/** Only these are asked for event logs: the operator's own RPC and the official one. The other public ones do not serve them (CHAIN). */
export function logEndpoints(): string[] {
  const all = endpoints();
  const without: readonly string[] = CHAIN.fallbackRpcs;
  return all.filter((u) => !without.includes(u));
}

export function endpoints(): string[] {
  const own = process.env.ROBINHOOD_RPC_URL || process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL;
  if (own && isLocal(own)) return [own];
  return [...new Set([...(own ? [own] : []), ...PUBLIC])];
}
