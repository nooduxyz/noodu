/*
 * The pictures of the cards, drawn in code. One unit is one dot. A scene paints with black; how dark a spot is decides how blue its dot gets.
 */
export type Scene = (g: CanvasRenderingContext2D, w: number, h: number, t: number) => void;
type G = CanvasRenderingContext2D;

const ink = (a: number) => `rgb(0 0 0 / ${a})`;
const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const clamp = (x: number) => Math.max(0, Math.min(1, x));

function box(g: G, x: number, y: number, w: number, h: number, r: number, from: number, to: number, edge = 0.95) {
  const f = g.createLinearGradient(x, y, x + w, y + h);
  f.addColorStop(0, ink(from));
  f.addColorStop(1, ink(to));
  g.fillStyle = f;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
  if (edge) {
    g.strokeStyle = ink(edge);
    g.lineWidth = 1;
    g.stroke();
  }
}

/** A coin seen from an angle: `turn` 1 is face on, 0 is its edge. */
function coin(g: G, x: number, y: number, r: number, turn = 1, alpha = 1) {
  const rx = Math.max(0.12, Math.abs(turn)) * r;
  g.save();
  g.globalAlpha = alpha;
  g.fillStyle = ink(0.92);
  g.beginPath();
  g.ellipse(x + 1.6, y + 0.4, rx, r, 0, 0, 6.3);
  g.fill();
  g.globalCompositeOperation = "destination-out";
  g.beginPath();
  g.ellipse(x, y, rx, r, 0, 0, 6.3);
  g.fill();
  g.globalCompositeOperation = "source-over";
  const f = g.createLinearGradient(x - rx, y - r, x + rx, y + r);
  f.addColorStop(0, ink(0.18));
  f.addColorStop(1, ink(0.5));
  g.fillStyle = f;
  g.beginPath();
  g.ellipse(x, y, rx, r, 0, 0, 6.3);
  g.fill();
  g.strokeStyle = ink(0.95);
  g.lineWidth = 1.1;
  g.stroke();
  g.lineWidth = Math.max(1, r * 0.2);
  g.beginPath();
  g.moveTo(x - rx * 0.36, y + r * 0.42);
  g.lineTo(x - rx * 0.36, y - r * 0.42);
  g.lineTo(x + rx * 0.36, y + r * 0.42);
  g.lineTo(x + rx * 0.36, y - r * 0.42);
  g.stroke();
  g.restore();
}

function letter(g: G, x: number, y: number, w: number, a = 1) {
  const h = w * 0.66;
  g.save();
  g.globalAlpha = a;
  g.globalCompositeOperation = "destination-out";
  g.fillRect(x - w / 2, y - h / 2, w, h);
  g.globalCompositeOperation = "source-over";
  box(g, x - w / 2, y - h / 2, w, h, 1, 0.16, 0.5);
  g.lineWidth = 1.1;
  g.beginPath();
  g.moveTo(x - w / 2, y - h / 2);
  g.lineTo(x, y + h * 0.08);
  g.lineTo(x + w / 2, y - h / 2);
  g.stroke();
  g.restore();
}

/** One sheet of lines on the left, one closed letter per line leaving to the right. */
export const file: Scene = (g, w, h, t) => {
  const sw = Math.min(40, w * 0.46);
  const top = h * 0.1;
  const sx = w * 0.05;
  g.save();
  g.translate(sx, top);
  box(g, 3, 3, sw, h + 6, 2, 0.75, 0.9, 0);
  g.globalCompositeOperation = "destination-out";
  g.fillRect(0, 0, sw, h + 9);
  g.globalCompositeOperation = "source-over";
  box(g, 0, 0, sw, h + 9, 2, 0.1, 0.34);
  g.fillStyle = ink(0.85);
  g.fillRect(4, 4, sw * 0.42, 2.4);
  const rows = Math.max(4, Math.floor((h - 12) / 8));
  for (let i = 0; i < rows; i++) {
    const p = clamp(((t * 0.42 + rows - i) % rows) / 1.2);
    const hot = 1 - p;
    g.fillStyle = ink(0.34 + 0.6 * hot);
    g.fillRect(4, 11 + i * 8, sw * 0.5, 2);
    g.fillRect(sw - 13, 11 + i * 8, 9, 2);
  }
  g.restore();
  for (let i = 0; i < rows + 2; i++) {
    const p = ((t * 0.42 + rows - i) % rows) / rows;
    const run = clamp(p * 1.5);
    const y0 = top + 12 + (i % rows) * 8;
    const x = sx + sw - 4 + ease(run) * (w - sw * 0.55);
    const y = y0 + Math.sin(run * 3.1 + i) * 5 - run * 4;
    letter(g, x, y, 10 + (i % 3) * 2, clamp(run * 6));
  }
};

/** A strongbox with a slot, coins dropping in. */
export const deposit: Scene = (g, w, h, t) => {
  const bw = Math.min(46, w * 0.7);
  const bh = h * 0.5;
  const x = (w - bw) / 2;
  const y = h * 0.44;
  for (let i = 0; i < 3; i++) {
    const p = (t * 0.32 + i / 3) % 1;
    const cy = -9 + ease(p) * (y + 11);
    g.save();
    g.beginPath();
    g.rect(0, -20, w, y + 21.5);
    g.clip();
    coin(g, w / 2 + (i - 1) * 2 * (1 - p), cy, 8.5, Math.cos(p * 7 + i));
    g.restore();
  }
  g.fillStyle = ink(0.7);
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + 6, y - 6);
  g.lineTo(x + bw + 6, y - 6);
  g.lineTo(x + bw + 6, y + bh - 6);
  g.lineTo(x + bw, y + bh);
  g.lineTo(x + bw, y);
  g.fill();
  g.globalCompositeOperation = "destination-out";
  g.fillRect(x, y, bw, bh);
  g.beginPath();
  g.roundRect(w / 2 - 9, y - 4.4, 24, 2.6, 1);
  g.fill();
  g.globalCompositeOperation = "source-over";
  box(g, x, y, bw, bh, 2, 0.2, 0.62);
  box(g, x + 4, y + 4, bw - 8, bh - 8, 1, 0.08, 0.36, 0.7);
  const [kx, ky, kr] = [x + bw / 2, y + bh / 2, Math.min(9, bh * 0.28)];
  g.fillStyle = ink(0.88);
  g.beginPath();
  g.arc(kx, ky, kr, 0, 6.3);
  g.fill();
  g.globalCompositeOperation = "destination-out";
  g.beginPath();
  g.arc(kx, ky, kr * 0.62, 0, 6.3);
  g.fill();
  g.globalCompositeOperation = "source-over";
  g.strokeStyle = ink(0.95);
  g.lineWidth = 1.5;
  for (let i = 0; i < 3; i++) {
    const a = t * 0.8 + (i * Math.PI) / 3;
    g.beginPath();
    g.moveTo(kx - Math.cos(a) * kr * 1.35, ky - Math.sin(a) * kr * 1.35);
    g.lineTo(kx + Math.cos(a) * kr * 1.35, ky + Math.sin(a) * kr * 1.35);
    g.stroke();
  }
};

/** An opened letter; its coin rises and travels in an arc to a stack. */
export const withdraw: Scene = (g, w, h, t) => {
  const ex = w * 0.27;
  const ey = h * 0.7;
  const ew = Math.min(40, w * 0.42);
  const eh = ew * 0.6;
  g.fillStyle = ink(0.75);
  g.beginPath();
  g.moveTo(ex - ew / 2, ey - eh / 2);
  g.lineTo(ex, ey - eh * 1.12);
  g.lineTo(ex + ew / 2, ey - eh / 2);
  g.fill();
  const tx = w * 0.79;
  const base = h * 0.94;
  const stack = 5;
  for (let i = 0; i < stack; i++) {
    const y = base - i * 6;
    g.globalCompositeOperation = "destination-out";
    g.beginPath();
    g.ellipse(tx, y, 14, 5, 0, 0, 6.3);
    g.fill();
    g.globalCompositeOperation = "source-over";
    g.fillStyle = ink(i % 2 ? 0.34 : 0.88);
    g.beginPath();
    g.ellipse(tx, y + 2.6, 14, 5, 0, 0, 6.3);
    g.fill();
    g.fillStyle = ink(0.24 + (i % 2) * 0.14);
    g.beginPath();
    g.ellipse(tx, y, 14, 5, 0, 0, 6.3);
    g.fill();
    g.strokeStyle = ink(0.95);
    g.lineWidth = 1;
    g.stroke();
  }
  for (let i = 0; i < 4; i++) {
    const p = (t * 0.2 + i / 4) % 1;
    const x = ex + (tx - ex) * ease(clamp(p * 1.15 - 0.1));
    const y = ey - eh * 0.2 + (base - stack * 6 - 8 - ey + eh * 0.2) * p - Math.sin(p * Math.PI) * h * 0.52;
    coin(g, x, y, 7.4, Math.cos(p * 9 + i), clamp(Math.min(p * 8, (1 - p) * 10)));
  }
  g.globalCompositeOperation = "destination-out";
  g.beginPath();
  g.moveTo(ex - ew / 2, ey - eh / 2);
  g.lineTo(ex, ey + 1);
  g.lineTo(ex + ew / 2, ey - eh / 2);
  g.lineTo(ex + ew / 2, ey + eh / 2);
  g.lineTo(ex - ew / 2, ey + eh / 2);
  g.fill();
  g.globalCompositeOperation = "source-over";
  const f = g.createLinearGradient(ex - ew / 2, ey - eh / 2, ex + ew / 2, ey + eh / 2);
  f.addColorStop(0, ink(0.16));
  f.addColorStop(1, ink(0.58));
  g.fillStyle = f;
  g.strokeStyle = ink(0.95);
  g.lineWidth = 1.1;
  g.beginPath();
  g.moveTo(ex - ew / 2, ey - eh / 2);
  g.lineTo(ex, ey + 1);
  g.lineTo(ex + ew / 2, ey - eh / 2);
  g.lineTo(ex + ew / 2, ey + eh / 2);
  g.lineTo(ex - ew / 2, ey + eh / 2);
  g.closePath();
  g.fill();
  g.stroke();
};

/** A slip of paper being printed, stamped with a tick. */
export const receipt: Scene = (g, w, h, t) => {
  const pw = Math.min(38, w * 0.58);
  const x = (w - pw) / 2 - 3;
  const p = clamp(((t * 0.16) % 1) * 1.9);
  const len = h * 0.34 + ease(p) * h * 0.5;
  const y = 7;
  box(g, x - 7, 1, pw + 14, 7, 2, 0.8, 0.95, 0);
  const paper = () => {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + pw, y);
    g.lineTo(x + pw, y + len);
    for (let i = 0; i < 6; i++) {
      g.lineTo(x + pw - ((i + 0.5) * pw) / 6, y + len + 3.4);
      g.lineTo(x + pw - ((i + 1) * pw) / 6, y + len);
    }
    g.closePath();
  };
  const f = g.createLinearGradient(x, y, x + pw, y + len);
  f.addColorStop(0, ink(0.42));
  f.addColorStop(0.25, ink(0.12));
  f.addColorStop(1, ink(0.36));
  g.fillStyle = f;
  g.strokeStyle = ink(0.95);
  g.lineWidth = 1.1;
  paper();
  g.fill();
  g.stroke();
  g.save();
  paper();
  g.clip();
  g.translate(0, y + len - h * 0.84);
  g.fillStyle = ink(0.85);
  for (let i = 0; i < 7; i++) {
    g.fillRect(x + 5, 6 + i * 6, i % 3 === 2 ? pw * 0.3 : pw * 0.44, 1.8);
    g.fillRect(x + pw - 12, 6 + i * 6, 7, 1.8);
  }
  g.restore();
  const s = clamp((((t * 0.16) % 1) - 0.56) * 9);
  if (s > 0) {
    const r = 11 + (1 - s) * 6;
    const [cx, cy] = [x + pw - 1, y + len - 11];
    g.globalCompositeOperation = "destination-out";
    g.beginPath();
    g.arc(cx, cy, r, 0, 6.3);
    g.fill();
    g.globalCompositeOperation = "source-over";
    g.fillStyle = ink(0.95 * s);
    g.beginPath();
    g.arc(cx, cy, r - 1, 0, 6.3);
    g.fill();
    g.globalCompositeOperation = "destination-out";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(cx - r * 0.42, cy);
    g.lineTo(cx - r * 0.08, cy + r * 0.34);
    g.lineTo(cx + r * 0.46, cy - r * 0.32);
    g.stroke();
    g.globalCompositeOperation = "source-over";
  }
};

/** A key that turns slowly around its long axis. */
export const key: Scene = (g, w, h, t) => {
  const s = Math.min(w / 74, h / 74);
  const turn = Math.cos(t * 0.7);
  const k = 0.35 + 0.65 * Math.abs(turn);
  g.save();
  g.translate(w / 2, h / 2 + Math.sin(t * 0.9) * 1.6);
  g.rotate(-0.72);
  g.scale(s, s);
  for (const back of [true, false]) {
    g.save();
    g.translate(0, back ? 3.4 * (1 - k * 0.5) : 0);
    g.scale(1, k);
    if (!back) {
      g.globalCompositeOperation = "destination-out";
      bow(g);
      g.fill("evenodd");
      g.globalCompositeOperation = "source-over";
    }
    const f = g.createLinearGradient(-34, -16, 34, 16);
    f.addColorStop(0, ink(back ? 0.96 : 0.62 - 0.24 * turn));
    f.addColorStop(0.5, ink(back ? 0.9 : 0.24));
    f.addColorStop(1, ink(back ? 0.96 : 0.7 + 0.2 * turn));
    g.fillStyle = f;
    bow(g);
    g.fill("evenodd");
    if (!back) {
      g.strokeStyle = ink(0.95);
      g.lineWidth = 1.2;
      g.stroke();
    }
    g.restore();
  }
  g.restore();
};
function bow(g: G) {
  g.beginPath();
  g.moveTo(-4, -3.6);
  g.lineTo(34, -3.6);
  g.lineTo(34, 13);
  g.lineTo(28, 13);
  g.lineTo(28, 8);
  g.lineTo(23, 8);
  g.lineTo(23, 11);
  g.lineTo(17, 11);
  g.lineTo(17, 3.6);
  g.lineTo(-4, 3.6);
  g.closePath();
  g.moveTo(-1, 0);
  g.arc(-17, 0, 16, 0, Math.PI * 2);
  g.moveTo(-10, 0);
  g.arc(-17, 0, 7, 0, Math.PI * 2, true);
}
