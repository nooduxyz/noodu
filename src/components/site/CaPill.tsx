"use client";

import Link from "next/link";
import { BRAND, TOKEN, explorerToken } from "@/config/brand";
import { CopyButton } from "@/components/site/CopyButton";

/* The token address, copyable. Before launch it says TBA and copies nothing. */
export function CaPill({ testid }: { testid: string }) {
  const live = TOKEN.isLive;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-field px-4 py-2" data-testid={testid}>
      <Link href="/token" className="text-[13px] underline-offset-2 hover:underline">{BRAND.symbol} CA</Link>
      <span className="nd-hash min-w-0 flex-1">{live ? BRAND.ca : "TBA, not launched yet"}</span>
      {live ? (
        <>
          <CopyButton text={BRAND.ca} label="Copy token address" />
          <a className="text-[13px] underline underline-offset-2" href={explorerToken(BRAND.ca)} target="_blank" rel="noreferrer">
            Explorer
          </a>
        </>
      ) : null}
    </div>
  );
}
