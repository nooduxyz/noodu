"use client";

import { DotBatch, PITCH, noise, useDots } from "@/components/dots/useDots";
import { BRAND } from "@/config/brand";

/** Two round clouds of dots on blue: a bright one at the left, a dim one at the right. A few dots are orange. */
export function CloudField() {
  const ref = useDots(() => {
    const white = new DotBatch();
    const warm = new DotBatch();
    return ({ ctx, w, h, t, px, py, on }) => {
      ctx.clearRect(0, 0, w, h);
      const phone = w < 820;
      const clouds = phone
        ? [{ x: w * 0.3, y: h - 90, r: 150, a: 0.75 }, { x: w * 0.95, y: h - 60, r: 110, a: 0.2 }]
        : [{ x: w * 0.12, y: h * 0.52, r: 205, a: 0.8 }, { x: w * 0.96, y: h * 0.2, r: 150, a: 0.2 }];
      const p = PITCH + 1;
      for (let r = 0; r * p < h + p; r++)
        for (let c = 0; c * p < w + p; c++) {
          let x = c * p;
          let y = r * p;
          let a = 0.05;
          for (const k of clouds) {
            const ang = Math.atan2(y - k.y, x - k.x);
            // Petals that wander, so the edge is never still.
            const edge = k.r * (0.86 + 0.14 * Math.sin(ang * 5 + t * 0.5) + 0.05 * Math.sin(ang * 11 - t * 0.7));
            const d = Math.hypot(x - k.x, y - k.y) / edge;
            if (d < 1) a = Math.max(a, k.a * (0.35 + 0.65 * Math.abs(Math.sin(d * 7 - t * 0.6 + ang * 2))) * (noise(c, r, Math.floor(t * 1.2 + noise(c, r) * 9)) < 0.3 ? 0.15 : 1));
          }
          const j = noise(c, r, 7) * 6.3;
          x += Math.cos(t * 1.3 + j) * 1.1;
          y += Math.sin(t * 1.1 + j) * 1.1;
          const d = Math.hypot(x - px, y - py);
          let size = 2.4;
          if (on > 0.01 && d < 140) {
            const k = (1 - d / 140) ** 2 * on;
            a = Math.min(1, a + k * 0.8);
            x += ((x - px) / (d || 1)) * k * 14;
            y += ((y - py) / (d || 1)) * k * 14;
            size += k;
          }
          (a > 0.4 && noise(c, r, 3) > 0.985 ? warm : white).add(x, y, size, a);
        }
      white.paint(ctx, "255 255 255");
      warm.paint(ctx, "255 170 60");
    };
  });
  return <canvas ref={ref} aria-hidden="true" />;
}

/** The name, large, made of dots that never quite sit still. */
export function DotWord() {
  const ref = useDots(() => {
    const small = document.createElement("canvas");
    const s = small.getContext("2d", { willReadFrequently: true })!;
    const batch = new DotBatch();
    return ({ ctx, w, h, t, px, py, on }) => {
      const p = w < 820 ? 4 : PITCH;
      const cols = Math.floor(w / p);
      const rows = Math.floor(h / p);
      if (cols < 4 || rows < 4) return;
      small.width = cols;
      small.height = rows;
      s.fillStyle = "#000";
      s.textAlign = "center";
      s.textBaseline = "alphabetic";
      const face = getComputedStyle(document.body).fontFamily;
      let size = rows * 1.28;
      s.font = `700 ${size}px ${face}`;
      size = Math.min(size, (size * cols * 0.96) / s.measureText(BRAND.name).width);
      s.font = `700 ${size}px ${face}`;
      s.fillText(BRAND.name, cols / 2, rows * 0.98);
      const { data } = s.getImageData(0, 0, cols, rows);
      ctx.clearRect(0, 0, w, h);
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          let a = data[(c + r * cols) * 4 + 3] / 255;
          if (a < 0.1) continue;
          const j = noise(c, r, 7) * 6.3;
          let x = (c + 0.5) * p + Math.cos(t * 1.6 + j) * 1.2;
          let y = (r + 0.5) * p + Math.sin(t * 1.3 + j) * 1.2;
          a *= 0.16 + 0.34 * noise(c, r, Math.floor(t * 0.8 + noise(c, r) * 9));
          const d = Math.hypot(x - px, y - py);
          if (on > 0.01 && d < 130) {
            const k = (1 - d / 130) ** 2 * on;
            a = Math.min(1, a + k);
            x += ((x - px) / (d || 1)) * k * 18;
            y += ((y - py) / (d || 1)) * k * 18;
          }
          batch.add(x, y, p * 0.36, a);
        }
      batch.paint(ctx, "1 0 255");
    };
  });
  return <canvas ref={ref} className="nd-word-canvas" aria-hidden="true" />;
}
