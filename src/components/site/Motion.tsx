"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

declare global {
  interface Window {
    __ndMotion?: boolean;
  }
}

/* Reveal on scroll. Elements are hidden only under html.js (set before paint by MOTION_BOOT) and shown here. */
export function Motion() {
  const path = usePathname();
  useEffect(() => {
    window.__ndMotion = true;
    if (!document.documentElement.classList.contains("js")) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          // Also what is already above the screen, for example after a restored scroll position.
          if (e.isIntersecting || e.boundingClientRect.bottom < 0) {
            e.target.classList.add("on");
            io.unobserve(e.target);
          }
      },
      { rootMargin: "0px 0px -12% 0px", threshold: 0.08 },
    );
    const watch = () => document.querySelectorAll("[data-reveal]:not(.on), [data-stagger]:not(.on)").forEach((el) => io.observe(el));
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, [path]);
  return null;
}
