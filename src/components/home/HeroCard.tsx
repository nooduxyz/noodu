"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DotIcon } from "@/components/dots/Icon";
import { TABS } from "@/config/nav";
import { POOL_TOKEN } from "@/config/contracts";
import { draft } from "@/lib/draft";

const TEXT = [
  { label: "Amount to deposit", go: "Go to deposit" },
  { label: "Amount to send", go: "Go to send" },
  { label: "Total to pay out", go: "Choose a CSV file" },
  { label: "Amount to withdraw", go: "Go to withdraw" },
];

/** The title whose colours follow time and the pointer. */
export function HeroTitle() {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let want = 0;
    let have = 0;
    const move = (e: PointerEvent) => void (e.pointerType !== "touch" && (want = (e.clientX / innerWidth - 0.5) * 70));
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (scrollY > innerHeight) return;
      have += (want - have) * 0.06;
      ref.current?.style.setProperty("--gx", `${(46 + Math.sin(now / 2600) * 34 - have).toFixed(2)}%`);
    };
    raf = requestAnimationFrame(loop);
    window.addEventListener("pointermove", move, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
    };
  }, []);
  return <h1 className="nd-h1" ref={ref}>Private payouts<br />for onchain teams</h1>;
}

export function HeroCard() {
  const [tab, setTab] = useState(0);
  const [amount, setAmount] = useState("");
  const router = useRouter();
  const go = () => {
    draft.amount = amount;
    draft.page = TABS[tab].href;
    router.push(TABS[tab].href);
  };
  return (
    <>
      <div className="nd-tabs mt-10" role="tablist" aria-label="What to do">
        {TABS.map((t, i) => (
          <button key={t.href} type="button" role="tab" id={`hero-tab-${i}`} aria-selected={tab === i} aria-controls="hero-panel" tabIndex={tab === i ? 0 : -1} onClick={() => setTab(i)}
            onKeyDown={(e) => {
              const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
              if (!d) return;
              const n = (tab + d + TABS.length) % TABS.length;
              setTab(n);
              document.getElementById(`hero-tab-${n}`)?.focus();
            }}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="nd-card" id="hero-panel" role="tabpanel" aria-labelledby={`hero-tab-${tab}`}>
        <div className="nd-fieldbox">
          <span className="nd-token"><DotIcon name="token" size={18} />{POOL_TOKEN.symbol}</span>
          <div className="min-w-0">
            <label htmlFor="hero-amount">{TEXT[tab].label}</label>
            <input id="hero-amount" className="nd-big" inputMode="decimal" placeholder="0" autoComplete="off" maxLength={14} value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} onKeyDown={(e) => e.key === "Enter" && go()} />
            <small>{TABS[tab].href === "/payout" ? "Compared with the total of your file." : "Real USDG. At most 500 in one deposit."}</small>
          </div>
        </div>
        <div className="nd-two">
          <Link href="/limits" className="nd-btn-line">What stays public</Link>
          <button type="button" className="nd-btn nd-herogo" onClick={go}>{TEXT[tab].go}</button>
          <Link href="/account" className="nd-btn nd-herostart">Open NOODU</Link>
        </div>
      </div>
    </>
  );
}
