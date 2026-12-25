"use client";

import { DotBatch, PITCH, noise, useDots } from "@/components/dots/useDots";
import * as scenes from "@/components/dots/scenes";

/** A scene painted small, one pixel per dot, then shown as dots. The pointer lights the dots around it and pushes them a little. */
export function DotArt({ scene, still }: { scene: keyof typeof scenes & ("file" | "deposit" | "withdraw" | "receipt" | "key"); still: string }) {
  const ref = useDots(() => {
    const big = document.createElement("canvas");
    const small = document.createElement("canvas");
    const g = big.getContext("2d")!;
    const s = small.getContext("2d", { willReadFrequently: true })!;
    const batch = new DotBatch();
    const X = 4;
    return ({ ctx, w, h, t, px, py, on }) => {
      const cols = Math.floor(w / PITCH);
      const rows = Math.floor(h / PITCH);
      if (cols < 4 || rows < 4) return;
      if (small.width !== cols || small.height !== rows) {
        small.width = cols;
        small.height = rows;
        big.width = cols * X;
        big.height = rows * X;
        s.imageSmoothingQuality = "high";
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
      g.clearRect(0, 0, big.width, big.height);
      g.setTransform(X, 0, 0, X, 0, 0);
      scenes[scene](g, cols, rows, t);
      s.clearRect(0, 0, cols, rows);
      s.drawImage(big, 0, 0, cols, rows);
      const { data } = s.getImageData(0, 0, cols, rows);
      const ox = (w - (cols - 1) * PITCH) / 2;
      const oy = (h - (rows - 1) * PITCH) / 2;
      ctx.clearRect(0, 0, w, h);
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          let a = data[(c + r * cols) * 4 + 3] / 255;
          let x = ox + c * PITCH;
          let y = oy + r * PITCH;
          if (a > 0.04) a = Math.min(1, a * (0.86 + 0.2 * noise(c, r, Math.floor(t * 1.4 + noise(c, r) * 7))));
          const dx = x - px;
          const dy = y - py;
          const d = Math.hypot(dx, dy);
          if (on > 0.01 && d < 90) {
            const k = (1 - d / 90) ** 2 * on;
            a = Math.min(1, a + k * (a > 0.04 ? 0.7 : 0.3));
            x += (dx / (d || 1)) * k * 7;
            y += (dy / (d || 1)) * k * 7;
          }
          batch.add(x, y, 2 + a * 0.95, a);
        }
      batch.paint(ctx, "1 0 255");
    };
  });
  return (
    <>
      <noscript>
        <img src={still} alt="" className="h-full w-full object-contain" />
      </noscript>
      <canvas ref={ref} className="h-full w-full" aria-hidden="true" data-scene={scene} />
    </>
  );
}
