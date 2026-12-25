"use client";

import { useEffect, useRef } from "react";

export type Frame = {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  /** Seconds since the canvas started; stands still when motion is reduced. */
  t: number;
  /** Pointer in canvas pixels, eased. `on` goes 0..1 as the pointer comes and leaves. */
  px: number;
  py: number;
  on: number;
};

/**
 * One animation loop per canvas: pixel ratio capped at 2, stopped offscreen and in a hidden tab, one still frame when the visitor asks for
 * less motion. Only a mouse or pen moves the dots; a finger scrolls the page as always, because nothing here listens on the canvas.
 */
export function useDots(make: () => (f: Frame) => void) {
  const ref = useRef<HTMLCanvasElement>(null);
  const maker = useRef(make);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const draw = maker.current();
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const p = { x: -999, y: -999, tx: -999, ty: -999, on: 0, inside: false };
    let w = 0;
    let h = 0;
    let raf = 0;
    let seen = false;
    let clock = 0;
    let last = 0;

    const paint = () => {
      if (w && h) draw({ ctx, w, h, t: still.matches ? 4 : clock, px: p.x, py: p.y, on: still.matches ? 0 : p.on });
    };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      clock += Math.min(0.05, last ? (now - last) / 1000 : 0);
      last = now;
      p.x += (p.tx - p.x) * 0.22;
      p.y += (p.ty - p.y) * 0.22;
      p.on += ((p.inside ? 1 : 0) - p.on) * 0.12;
      paint();
    };
    const run = () => {
      const go = seen && !document.hidden && !still.matches;
      if (go && !raf) {
        last = 0;
        raf = requestAnimationFrame(loop);
      } else if (!go && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      if (still.matches) paint();
    };
    const size = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = r.width;
      h = r.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paint();
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch" || !seen) return;
      const r = canvas.getBoundingClientRect();
      p.tx = e.clientX - r.left;
      p.ty = e.clientY - r.top;
      const inside = p.tx > -60 && p.ty > -60 && p.tx < r.width + 60 && p.ty < r.height + 60;
      if (inside && !p.inside && p.on < 0.05) {
        p.x = p.tx;
        p.y = p.ty;
      }
      p.inside = inside;
    };
    const leave = () => (p.inside = false);
    const io = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      run();
    });
    const ro = new ResizeObserver(size);
    size();
    io.observe(canvas);
    ro.observe(canvas);
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    document.addEventListener("visibilitychange", run);
    still.addEventListener("change", run);
    void document.fonts?.ready.then(paint);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      document.removeEventListener("visibilitychange", run);
      still.removeEventListener("change", run);
    };
  }, []);
  return ref;
}

export const PITCH = 7;
const BINS = 12;

/** Collects dots by strength and paints each strength in one go. */
export class DotBatch {
  private bins: number[][] = Array.from({ length: BINS }, () => []);
  add(x: number, y: number, r: number, alpha: number) {
    if (alpha < 0.03) return;
    this.bins[Math.min(BINS - 1, Math.floor(alpha * BINS))].push(x, y, r);
  }
  paint(ctx: CanvasRenderingContext2D, rgb: string) {
    this.bins.forEach((b, i) => {
      if (!b.length) return;
      ctx.fillStyle = `rgb(${rgb} / ${(i + 0.6) / BINS})`;
      ctx.beginPath();
      for (let k = 0; k < b.length; k += 3) {
        ctx.moveTo(b[k] + b[k + 2], b[k + 1]);
        ctx.arc(b[k], b[k + 1], b[k + 2], 0, 6.2832);
      }
      ctx.fill();
      b.length = 0;
    });
  }
}

/** Steady noise per cell, 0..1. */
export const noise = (x: number, y: number, k = 0) => {
  let n = Math.imul(x + 1, 374761393) + Math.imul(y + 1, 668265263) + Math.imul(k, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
