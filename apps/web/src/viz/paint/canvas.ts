/**
 * Small canvas runtime: device pixels, resize, off-screen pause, reduced motion. No dependencies.
 * A canvas a few screens away is drawn once, so fast scrolling never meets an empty plate. It moves only while on screen.
 */
export interface FrameInfo { w: number; h: number; dpr: number; t: number; dt: number; reduced: boolean }
export interface Painter {
  /** Called whenever the size changes, before the next frame. */
  resize?(ctx: CanvasRenderingContext2D, f: FrameInfo): void;
  /** Return true to keep animating, anything else to rest until invalidate(). */
  frame(ctx: CanvasRenderingContext2D, f: FrameInfo): boolean | void;
}
export interface Mounted { invalidate(): void; destroy(): void }

export function mountCanvas(canvas: HTMLCanvasElement, painter: Painter, maxDpr = 2): Mounted {
  const ctx = canvas.getContext('2d');
  if (!ctx) return { invalidate() {}, destroy() {} };
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  let raf = 0, visible = false, near = false, dead = false, last = 0, dirty = true, sized = false;
  const f: FrameInfo = { w: 0, h: 0, dpr: 1, t: 0, dt: 0, reduced: mq.matches };

  const size = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
    if (!near && !visible) return;
    if (w === f.w && h === f.h && dpr === f.dpr && sized) return;
    f.w = w; f.h = h; f.dpr = dpr; sized = true;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    painter.resize?.(ctx, f);
    dirty = true; kick();
  };
  const loop = (now: number) => {
    raf = 0;
    if (dead || !sized || !(visible || (near && dirty))) return;
    f.dt = last ? Math.min(64, now - last) : 16; last = now; f.t += f.dt; f.reduced = mq.matches;
    dirty = false;
    const more = painter.frame(ctx, f);
    if (more || dirty) kick(); else last = 0;
  };
  const kick = () => { if (!raf && !dead && (visible || (near && dirty))) raf = requestAnimationFrame(loop); };

  const ro = new ResizeObserver(size); ro.observe(canvas);
  const io = new IntersectionObserver((es) => {
    visible = es[es.length - 1].isIntersecting;
    if (visible) { last = 0; size(); kick(); }
  }, { rootMargin: '120px' });
  io.observe(canvas);
  const nearby = new IntersectionObserver((es) => { near = es[es.length - 1].isIntersecting; if (near) { size(); kick(); } }, { rootMargin: '2400px' });
  nearby.observe(canvas);
  const onMq = () => { dirty = true; kick(); };
  mq.addEventListener('change', onMq);
  return {
    invalidate() { dirty = true; kick(); },
    destroy() { dead = true; if (raf) cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); nearby.disconnect(); mq.removeEventListener('change', onMq); },
  };
}

/** Deterministic random numbers, so every plate is the same on every visit. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function seedOf(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/** 8×8 Bayer matrix, 0..1. Shared by the halftone and the luminous dither. */
export const BAYER8 = (() => {
  let m = [[0]];
  for (let k = 0; k < 3; k++) {
    const n = m.length, o: number[][] = Array.from({ length: n * 2 }, () => []);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = m[y][x] * 4; o[y][x] = v; o[y][x + n] = v + 2; o[y + n][x] = v + 3; o[y + n][x + n] = v + 1; }
    m = o;
  }
  return m.map((r) => r.map((v) => (v + 0.5) / 64));
})();

/** next/font family names, read from the CSS variables on the canvas. */
export const fontOf = (c: HTMLCanvasElement, name: '--mono' | '--body' | '--display') => getComputedStyle(c).getPropertyValue(name).trim() || (name === '--mono' ? 'monospace' : 'serif');

export const INK = '#0B0E14';
export const PAPER = '#EAF0FA';
export const DARK = '#07090D';
export const OXIDE = '#1457F5';
