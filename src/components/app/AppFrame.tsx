"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NotDeployed } from "@/components/app/parts";
import { TABS } from "@/config/nav";
import { poolLive } from "@/config/contracts";

/** The card of the home page, as the frame of every app page: the same tabs, the same surface. */
export function AppFrame({ children, wide = false, closed }: { children: React.ReactNode; wide?: boolean; closed?: string }) {
  const path = usePathname();
  return (
    <div className={`nd-app ${wide ? "wide" : ""}`}>
      <nav className="nd-tabs" aria-label="Steps">
        {TABS.map((t) => <Link key={t.href} href={t.href} aria-current={path === t.href ? "page" : undefined}>{t.label}</Link>)}
      </nav>
      <div className="nd-card">
        <div className="nd-stack">
          {closed && !poolLive() ? <NotDeployed what={closed} /> : null}
          {children}
        </div>
      </div>
      <nav className="nd-applinks" aria-label="Also in the app">
        <Link href="/account" aria-current={path === "/account" ? "page" : undefined}>Your account</Link>
        <Link href="/receipt">Check a receipt</Link>
        <Link href="/limits">What stays public</Link>
      </nav>
    </div>
  );
}
