import Link from "next/link";
import { DotWord } from "@/components/dots/Fields";
import { Mark } from "@/components/site/Mark";
import { CaPill } from "@/components/site/CaPill";
import { BRAND, hasGithub } from "@/config/brand";
import { NAV, SMALL_LINKS } from "@/config/nav";

export function SiteFooter() {
  return (
    <footer className="nd-footer">
      <div className="nd-container">
        <div className="nd-footgrid">
          <nav aria-label="Footer">
            {NAV.map((g) => (
              <div key={g.label}>
                <h2>{g.label}</h2>
                <ul>{g.items.map((i) => <li key={i.href}><Link href={i.href}>{i.label}</Link></li>)}</ul>
              </div>
            ))}
          </nav>
          <div>
            <Link href="/" className="nd-logo text-ink" aria-label={`${BRAND.name}, home`}><Mark /><span>noodu</span></Link>
            <p className="mt-4 text-[#6a7172]">{BRAND.tagline}</p>
            <div className="mt-6"><CaPill testid="footer-ca" /></div>
          </div>
        </div>
        <div className="nd-footbottom">
          <span className="flex flex-wrap gap-x-5">
            {SMALL_LINKS.map((l) => <Link key={l.href} href={l.href}>{l.label}</Link>)}
            {BRAND.hasX ? <a href={BRAND.x} target="_blank" rel="noreferrer">X</a> : null}
            {hasGithub ? <a href={BRAND.github} target="_blank" rel="noreferrer">Source</a> : null}
          </span>
          <span>An independent project. Not made or endorsed by Robinhood, or by the issuer of USDG.</span>
        </div>
        <DotWord />
      </div>
    </footer>
  );
}
