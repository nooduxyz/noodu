"use client";

import { DotBatch, PITCH, noise, useDots } from "@/components/dots/useDots";

/*
 * The shape behind the first screen: a trefoil knot, one closed line that is hard to follow. It is computed in 3D and shown as dots on a
 * fixed grid. The pointer tilts it, pushes nearby dots aside and lights them, also where there is only the empty grid.
 */
const ALONG = 640;
const AROUND = 36;
const TUBE = 0.44;
const REACH = 130;

function surface() {
  const out = new Float32Array(ALONG * AROUND * 6);
  const at = (u: number) => [Math.sin(u) + 2 * Math.sin(2 * u), Math.cos(u) - 2 * Math.cos(2 * u), -1.15 * Math.sin(3 * u)];
  let k = 0;
  for (let i = 0; i < ALONG; i++) {
    const u = (i / ALONG) * Math.PI * 2;
    const [a, b] = [at(u), at(u + 0.001)];
    let d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(...d);
    d = d.map((v) => v / l);
    // Two directions across the line.
    let n = [d[1], -d[0], 0];
    const ln = Math.hypot(...n) || 1;
    n = n.map((v) => v / ln);
    const m = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]];
    for (let j = 0; j < AROUND; j++) {
      const v = (j / AROUND) * Math.PI * 2;
      const [c, s] = [Math.cos(v), Math.sin(v)];
      for (let q = 0; q < 3; q++) out[k + 3 + q] = c * n[q] + s * m[q];
      for (let q = 0; q < 3; q++) out[k + q] = a[q] + TUBE * out[k + 3 + q];
      k += 6;
    }
  }
  return out;
}

export function Knot() {
  const ref = useDots(() => {
    const pts = surface();
    const batch = new DotBatch();
    let depth = new Float32Array(0);
    let shade = new Float32Array(0);
    let tiltX = 0;
    let tiltY = 0;
    return ({ ctx, w, h, t, px, py, on }) => {
      const cols = Math.ceil(w / PITCH);
      const rows = Math.ceil(h / PITCH);
      if (depth.length !== cols * rows) {
        depth = new Float32Array(cols * rows);
        shade = new Float32Array(cols * rows);
      }
      depth.fill(-1e9);
      shade.fill(0);
      tiltX += ((on * (py / h - 0.5)) * 0.9 - tiltX) * 0.06;
      tiltY += ((on * (px / w - 0.5)) * 1.3 - tiltY) * 0.06;
      const phone = w < 820;
      const scale = phone ? Math.min(w / 9, 38) : Math.min(h / 7, w / 8);
      const cx = w / 2;
      const cy = phone ? h - 160 : h * 0.49;
      const ry = t * 0.28 + tiltY + window.scrollY * 0.0011;
      const rx = 0.35 + Math.sin(t * 0.21) * 0.25 + tiltX;
      const [cyA, syA, cxA, sxA] = [Math.cos(ry), Math.sin(ry), Math.cos(rx), Math.sin(rx)];
      for (let i = 0; i < pts.length; i += 6) {
        const x = pts[i] * cyA + pts[i + 2] * syA;
        const z0 = pts[i + 2] * cyA - pts[i] * syA;
        const y = pts[i + 1] * cxA - z0 * sxA;
        const z = pts[i + 1] * sxA + z0 * cxA;
        const f = 9 / (9 - z);
        const cell = Math.round((cx + x * scale * f) / PITCH) + Math.round((cy - y * scale * f) / PITCH) * cols;
        if (cell < 0 || cell >= depth.length || z <= depth[cell]) continue;
        depth[cell] = z;
        const nx = pts[i + 3] * cyA + pts[i + 5] * syA;
        const nz0 = pts[i + 5] * cyA - pts[i + 3] * syA;
        const ny = pts[i + 4] * cxA - nz0 * sxA;
        const nz = pts[i + 4] * sxA + nz0 * cxA;
        const light = Math.max(0, 0.45 * nx + 0.6 * ny + 0.66 * nz);
        shade[cell] = 0.1 + (1 - light) * 0.26 + Math.max(0, z) * 0.05;
      }
      ctx.clearRect(0, 0, w, h);
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          let a = shade[c + r * cols];
          // Dots come and go, each with its own rhythm.
          if (a) {
            const beat = noise(c, r) * 9 + t * 0.9;
            const n = noise(c, r, Math.floor(beat));
            a *= n < 0.26 ? 0.12 : 0.65 + n * 0.5;
          }
          let x = c * PITCH;
          let y = r * PITCH;
          let size = 2.7;
          if (on > 0.01) {
            const dx = x - px;
            const dy = y - py;
            const d = Math.hypot(dx, dy);
            if (d < REACH) {
              const k = (1 - d / REACH) ** 2 * on;
              const push = (k * 26) / (d || 1);
              x += dx * push;
              y += dy * push;
              a = Math.min(0.95, a * (1 + 2.2 * k) + k * (0.16 + 0.4 * noise(c, r)));
              size = 1.6 + (a > 0.25 ? 1.3 : 0.8) + k * 0.5;
            }
          }
          if (a) batch.add(x, y, size, a);
        }
      batch.paint(ctx, "1 0 255");
    };
  });
  return (
    <div className="nd-shape" aria-hidden="true">
      <div>
        <canvas ref={ref} data-testid="hero-dots" />
      </div>
    </div>
  );
}
