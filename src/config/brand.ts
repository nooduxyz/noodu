// Single place to change project identity. Everything on the site reads from here.
// To publish the token contract address, replace the value of CA below. The header, the footer, the token page and every
// explorer link derive from it. Anything that is not a 0x + 40 hex address is treated as "not launched yet".

/** Contract address of the $NOODU token on Robinhood Chain. Any value that is not an address reads as "not launched yet". */
const CA: string = "0xc08b379a853730040a8D123CEcF6Bd9084B7741A";

/** True once the domain serves this site. While false, pages carry noindex. */
export const DOMAIN_LIVE = true;

export const isAddress = (v: string): v is `0x${string}` => /^0x[0-9a-fA-F]{40}$/.test(v);

const NAME = "NOODU";
const TICKER = "NOODU";
const DOMAIN = "noodu.xyz";
/** X account without the @. Empty hides every X link, twitter:site and sameAs. */
const X_HANDLE: string = "nooduxyz";

export const BRAND = {
  name: NAME,
  slug: "noodu",
  ticker: TICKER,
  symbol: `$${TICKER}`,
  domain: DOMAIN,
  url: `https://${DOMAIN}`,
  tagline: "Private payouts for onchain teams.",
  slogan: "Paid, not published.",
  description: `${NAME} makes private payouts for onchain teams on Robinhood Chain, in USDG and with small limits. Deposit once, pay many people from a CSV file, and each of them withdraws. Deposits, withdrawals and the wallets that send them are public; who was paid and how much is not published.`,
  x: X_HANDLE ? `https://x.com/${X_HANDLE}` : "",
  hasX: X_HANDLE.length > 0,
  xHandle: X_HANDLE ? `@${X_HANDLE}` : "",
  /** Public source repository. An empty value hides every link to it. */
  github: "https://github.com/nooduxyz/noodu" as string,
  ca: CA,
} as const;

/** True once BRAND.github points at an actual repository (owner/name). */
export const hasGithub = /^https:\/\/github\.com\/[^/]+\/[^/]+/.test(BRAND.github);

// Robinhood Chain mainnet. An operator can point the site at another RPC of the same network with ROBINHOOD_RPC_URL (server) /
// NEXT_PUBLIC_ROBINHOOD_RPC_URL (browser). Both are optional.
const PUBLIC_RPC = "https://rpc.mainnet.chain.robinhood.com";

export const CHAIN = {
  id: 4663,
  hex: "0x1237",
  name: "Robinhood Chain",
  nativeSymbol: "ETH",
  decimals: 18,
  publicRpc: PUBLIC_RPC,
  rpc: process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL || PUBLIC_RPC,
  /**
   * Public endpoints of two other operators, asked 25 Dec 2026. Both answer calls and receipts, which is what the second opinion before a
   * new payment needs. Neither gives the event list: the first refuses it, the second allows 100 blocks at a time.
   */
  fallbackRpcs: ["https://robinhood-rpc.publicnode.com", "https://robinhood.drpc.org"],
  explorer: "https://robinhoodchain.blockscout.com",
} as const;

/** wallet_addEthereumChain parameters, used when the wallet does not know the chain yet (error 4902). */
export function addChainParams() {
  return {
    chainId: CHAIN.hex,
    chainName: CHAIN.name,
    rpcUrls: [CHAIN.publicRpc],
    blockExplorerUrls: [CHAIN.explorer],
    nativeCurrency: { name: "Ether", symbol: CHAIN.nativeSymbol, decimals: CHAIN.decimals },
  };
}

export const TOKEN = {
  get isLive() {
    return isAddress(BRAND.ca);
  },
};

export const explorerAddress = (address: string) => `${CHAIN.explorer}/address/${address}`;
export const explorerToken = (address: string) => `${CHAIN.explorer}/token/${address}`;
export const explorerTx = (hash: string) => `${CHAIN.explorer}/tx/${hash}`;

export function shortAddress(address: string, head = 6, tail = 4) {
  return address.length <= head + tail + 2 ? address : `${address.slice(0, head)}…${address.slice(-tail)}`;
}

/** Launch venue, shown only once CA is an address. */
export const LAUNCHPAD = { name: "Pons", tokenUrl: (address: string) => `https://ponsfamily.com/launchpad/${address.toLowerCase()}` } as const;
