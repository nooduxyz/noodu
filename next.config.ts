import type { NextConfig } from "next";

/*
 * Content-Security-Policy. connect-src lists every host the browser talks to: this site and the chain's public RPCs (reads that
 * name a wallet go there directly). Next.js inline bootstrap scripts need 'unsafe-inline' without a nonce setup (a nonce would make
 * every page dynamic). Installed wallets announce their icon as a data: address (EIP-6963); no picture comes from another host, and
 * nothing is framed. 'wasm-unsafe-eval' lets the prover run as WebAssembly; plain eval stays forbidden.
 */
const origin = (u?: string) => {
  try {
    return u ? new URL(u).origin : "";
  } catch {
    return "";
  }
};

const connect = [
  "'self'",
  "blob:",
  "data:",
  "https://rpc.mainnet.chain.robinhood.com",
  "https://robinhood-rpc.publicnode.com",
  "https://robinhood.drpc.org",
  origin(process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL),
  origin(process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL?.replace("127.0.0.1", "localhost")), // the second name of a local test chain
]
  .filter((v, i, all) => v && all.indexOf(v) === i)
  .join(" ");

const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src ${connect}`,
  "frame-src 'none'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // Next writes agent instruction files at the repo root unless this is off.
  // The public repository carries no Markdown but its README.
  agentRules: false,
  // Put metadata in <head> for every client, so titles, canonicals and share
  // cards are in the first HTML any crawler or link previewer reads.
  htmlLimitedBots: /.*/,
  // Every picture is a finished .webp shown with <img>, so the image optimizer route is not needed.
  images: { unoptimized: true },
  // Self-contained server for the Docker image (Coolify); Vercel ignores it.
  output: "standalone",
  // Lets a second build (local end-to-end tests) live next to the production one.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // The forge tests are not part of the site bundle.
  outputFileTracingExcludes: { "*": ["contracts/**", "circuits/**"] },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          // Both let the prover use several threads (shared memory). Where a browser does not know "credentialless", it proves on one.
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Embedder-Policy", value: "credentialless" },
          // The page makes keys to money, so a browser that came once never asks over plain http again. This host only, for a year.
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      // The prover files are pinned by sha256 in src/lib/zk/files.json and requested with that hash in the address.
      { source: "/zk/:path*", has: [{ type: "query", key: "v" }], headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
};

export default nextConfig;
