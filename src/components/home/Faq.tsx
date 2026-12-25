"use client";

import Link from "next/link";
import { useState } from "react";
import { DotChevron } from "@/components/dots/Icon";

export function Faq({ items }: { items: { q: string; a: string; links: [string, string][] }[] }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="nd-faqlist" data-stagger>
      {items.map((x, i) => (
        <div className="nd-q" key={x.q}>
          <h3>
            <button type="button" aria-expanded={open === i} aria-controls={`a-${i}`} id={`q-${i}`} onClick={() => setOpen(open === i ? null : i)}>
              <DotChevron size={14} />
              <span>{x.q}</span>
            </button>
          </h3>
          <div className={`nd-a ${open === i ? "open" : ""}`} id={`a-${i}`} role="region" aria-labelledby={`q-${i}`}>
            <div><p>{x.a}</p><p className="nd-alinks">{x.links.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}</p></div>
          </div>
        </div>
      ))}
    </div>
  );
}
