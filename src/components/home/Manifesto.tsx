"use client";

import { useEffect, useRef } from "react";

/** Words come up one after another while the section scrolls by. Without JavaScript, with reduced motion and on phones, all are plain text. */
export function Manifesto({ paragraphs }: { paragraphs: string[] }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const words = [...el.querySelectorAll<HTMLElement>(".nd-word")];
    let raf = 0;
    const paint = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const tall = r.height > innerHeight * 1.5;
      // Desktop: over the sticky travel. Phone: as the block crosses the screen.
      const p = tall ? (innerHeight * 0.35 - r.top) / (r.height - innerHeight * 0.9) : (innerHeight * 0.92 - r.top) / (r.height + innerHeight * 0.2);
      words.forEach((w, i) => (w.style.opacity = String(Math.max(0.15, Math.min(1, 0.15 + (p * (words.length + 8) - i) * 0.2)))));
    };
    const ask = () => (raf ||= requestAnimationFrame(paint));
    paint();
    window.addEventListener("scroll", ask, { passive: true });
    window.addEventListener("resize", ask);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", ask);
      window.removeEventListener("resize", ask);
    };
  }, []);
  return (
    <section className="nd-manifesto" ref={ref} aria-label="Why">
      <div className="nd-container">
        {paragraphs.map((p) => (
          <p key={p}>{p.split(" ").map((w, i) => <span key={i}><span className="nd-word">{w}</span> </span>)}</p>
        ))}
      </div>
    </section>
  );
}
