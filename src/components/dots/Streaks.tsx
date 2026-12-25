"use client";

import { useEffect, useRef } from "react";
import { DotBatch, PITCH, noise, useDots } from "@/components/dots/useDots";

/** Columns of dots that run up and down behind a card: faint at rest, clear while the pointer is on the card. */
export function Streaks({ rgb = "1 0 255", rest = 0.1, strong = 0.5, gap = 13 }: { rgb?: string; rest?: number; strong?: number; gap?: number }) {
  const hover = useRef(0);
  const ref = useDots(() => {
    const batch = new DotBatch();
    let level = 0;
    return ({ ctx, w, h, t, px }) => {
      level += (hover.current - level) * 0.09;
      ctx.clearRect(0, 0, w, h);
      const cols = Math.ceil(w / PITCH);
      const rows = Math.ceil(h / PITCH);
      for (let g = 0; g * gap < cols; g++) {
        const c0 = g * gap + Math.floor(noise(g, 1) * (gap - 4));
        const len = 12 + Math.floor(noise(g, 2) * 22);
        const speed = (5 + noise(g, 3) * 9) * (noise(g, 4) > 0.5 ? 1 : -1) * (1 + level);
        const span = rows + len * 2;
        const head = ((((noise(g, 5) * span + t * speed) % span) + span) % span) - len;
        const near = 1 - Math.min(1, Math.abs(c0 * PITCH - px) / 160);
        const a = rest + (strong - rest) * level * (0.35 + 0.65 * near);
        for (let k = 0; k < len; k++) {
          const r = Math.floor(head) + k;
          if (r < 0 || r >= rows) continue;
          const fade = Math.sin((Math.PI * (k + 0.5)) / len);
          for (let s = 0; s < 3; s++) if (noise(c0 + s, r) > 0.16) batch.add((c0 + s) * PITCH + 3, r * PITCH + 3, 2.1, a * fade * (s === 1 ? 1 : 0.6));
        }
      }
      batch.paint(ctx, rgb);
    };
  });
  useEffect(() => {
    const box = ref.current?.parentElement;
    if (!box) return;
    const enter = (e: PointerEvent) => void (e.pointerType !== "touch" && (hover.current = 1));
    const leave = () => void (hover.current = 0);
    box.addEventListener("pointerenter", enter);
    box.addEventListener("pointerleave", leave);
    return () => {
      box.removeEventListener("pointerenter", enter);
      box.removeEventListener("pointerleave", leave);
    };
  }, [ref]);
  return <canvas ref={ref} className="nd-streaks" aria-hidden="true" />;
}
