"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { NavChevron, DotIcon, DotMenu } from "@/components/dots/Icon";
import { Mark } from "@/components/site/Mark";
import { NavWallet } from "@/components/wallet/WalletButton";
import { BRAND } from "@/config/brand";
import { poolLive } from "@/config/contracts";
import { NAV, type Group } from "@/config/nav";

export function SiteHeader() {
  const path = usePathname();
  const [open, setOpen] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [dark, setDark] = useState(false);
  const nav = useRef<HTMLElement>(null);

  // The header takes the colour of the section under it.
  useEffect(() => {
    let raf = 0;
    const look = () => {
      raf = 0;
      setDark([...document.querySelectorAll("[data-dark]")].some((el) => {
        const r = el.getBoundingClientRect();
        return r.top <= 32 && r.bottom >= 32;
      }));
    };
    const ask = () => (raf ||= requestAnimationFrame(look));
    ask();
    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", ask);
      window.removeEventListener("resize", ask);
    };
  }, [path]);

  useEffect(() => {
    if (!open && !drawer) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(null);
      setDrawer(false);
    };
    const away = (e: PointerEvent) => void (!drawer && !nav.current?.contains(e.target as Node) && setOpen(null));
    window.addEventListener("keydown", key);
    document.addEventListener("pointerdown", away);
    const old = document.body.style.overflow;
    if (drawer) document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", away);
      document.body.style.overflow = old;
    };
  }, [open, drawer]);

  const shut = () => {
    setOpen(null);
    setDrawer(false);
  };
  const rows = (g: Group) =>
    g.items.map((i) => (
      <Link key={i.href} href={i.href} onClick={shut}>
        <span className="nd-tile"><DotIcon name={i.icon} /></span>
        <span>{i.label}<small>{i.note}</small></span>
      </Link>
    ));

  return (
    <>
      <aside className="nd-announce" aria-label="Status">
        <p>
          <span>{poolLive() ? "Early mainnet, small limits." : "Contracts not deployed yet."}</span>
          <span>No independent review yet.</span>
          <Link href="/limits" className="underline-offset-2 hover:underline">What stays public →</Link>
        </p>
      </aside>
      <header className={`nd-header ${dark && !drawer ? "dark" : ""}`}>
        <div className="nd-container nd-navrow">
          <Link href="/" className="nd-logo justify-self-start" aria-label={`${BRAND.name}, home`} onClick={shut}>
            <Mark />
            <span>noodu</span>
          </Link>
          <nav className="nd-nav" ref={nav} aria-label="Main">
            {NAV.map((g, i) => (
              <div className="nd-navitem" key={g.label} onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(g.label)} onPointerLeave={(e) => e.pointerType === "mouse" && setOpen(null)}>
                <button type="button" className="nd-trigger" aria-expanded={open === g.label} aria-controls={`menu-${i}`} onClick={(e) => setOpen(open === g.label && e.detail === 0 ? null : g.label)}>
                  {g.label} <NavChevron />
                </button>
                {open === g.label ? <div className="nd-panelwrap"><div className="nd-panel" id={`menu-${i}`}>{rows(g)}</div></div> : null}
              </div>
            ))}
          </nav>
          <div className="nd-actions">
            <div className="nd-wide"><NavWallet /></div>
            <Link href="/account" className="nd-pill go" onClick={shut}>
              Open {BRAND.name} <NavChevron right />
            </Link>
            <button type="button" className="nd-burger" aria-label={drawer ? "Close menu" : "Open menu"} aria-expanded={drawer} onClick={() => { setOpen(null); setDrawer(!drawer); }}>
              <DotMenu open={drawer} />
            </button>
          </div>
        </div>
        {drawer ? (
          <nav className="nd-drawer" data-testid="drawer" aria-label="Menu">
            {NAV.map((g, i) => (
              <div key={g.label}>
                <button type="button" className="nd-drawrow" aria-expanded={open === g.label} aria-controls={`drawer-${i}`} onClick={() => setOpen(open === g.label ? null : g.label)}>
                  {g.label} <NavChevron size={16} />
                </button>
                {open === g.label ? <div className="nd-drawlist" id={`drawer-${i}`}>{rows(g)}</div> : null}
              </div>
            ))}
            <div className="nd-drawwallet"><NavWallet className="nd-drawrow" /></div>
          </nav>
        ) : null}
      </header>
    </>
  );
}
