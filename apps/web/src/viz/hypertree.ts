import { rng, seedOf, type Painter } from './canvas';
import { rgb } from './spectrum';

/**
 * SLH-DSA-SHA2-128s as a climb: 14 FORS trees of height 12 at the foot, then 7 Merkle layers of height 9.
 * Each layer's root becomes one leaf of the layer above. Only the authentication path is lit.
 * (FORS trees are drawn to depth 7 of 12: deeper branches would be thinner than a pixel.)
 */
export function hypertreePainter(get: () => { fraction: number; seed: string }): Painter {
  let shown = 0, back: HTMLCanvasElement | null = null, key = '';
  const LAYERS = 7, H = 9, FORS = 14, FD = 7;
  interface Tri { cx: number; top: number; bot: number; half: number; leaf: number }
  let tris: Tri[] = [], forsY = 0, forsH = 0;

  const layout = (w: number, h: number, seed: string) => {
    const r = rng(seedOf(seed)), gap = Math.max(4, h * 0.01);
    forsH = h * 0.14; forsY = h - forsH;
    const each = (h - forsH - 12) / LAYERS, half = Math.min(w * 0.31, 340);
    tris = []; let cx = w / 2;
    for (let row = 0; row < LAYERS; row++) { // row 0 is the top tree
      const top = 10 + row * each, t: Tri = { cx, top, bot: top + each - gap, half, leaf: 0 };
      // choose a leaf whose position leaves room for the next tree
      const lo = Math.max(half + 2, t.cx - half), hi = Math.min(w - half - 2, t.cx + half), want = lo + r() * Math.max(0, hi - lo);
      t.leaf = Math.max(0, Math.min(511, Math.floor(((want - t.cx + half) / (2 * half)) * 512)));
      tris.push(t); cx = t.cx - half + (2 * half * (t.leaf + 0.5)) / 512;
    }
  };
  const node = (t: Tri, d: number, i: number): [number, number] => [t.cx - t.half + (2 * t.half * (i + 0.5)) / (1 << d), t.top + ((t.bot - t.top) * d) / H];

  return {
    resize() { key = ''; },
    frame(ctx, f) {
      const { w, h, dpr } = f, { fraction, seed } = get(), k = `${w}x${h}x${seed}`, fw = w / FORS;
      if (k !== key) {
        key = k; layout(w, h, seed);
        back = document.createElement('canvas'); back.width = w * dpr; back.height = h * dpr;
        const b = back.getContext('2d')!; b.scale(dpr, dpr);
        for (const t of tris) for (let d = 0; d < H; d++) {
          b.strokeStyle = `rgba(236,229,211,${0.36 - d * 0.031})`; b.lineWidth = d < 3 ? 0.8 : 0.5; b.beginPath();
          for (let i = 0; i < 1 << d; i++) { const [x, y] = node(t, d, i), [x1, y1] = node(t, d + 1, i * 2), [x2, y2] = node(t, d + 1, i * 2 + 1); b.moveTo(x1, y1); b.lineTo(x, y); b.lineTo(x2, y2); }
          b.stroke();
        }
        for (let j = 0; j < FORS; j++) for (let d = 0; d < FD; d++) {
          b.strokeStyle = `rgba(236,229,211,${0.32 - d * 0.034})`; b.lineWidth = 0.5; b.beginPath();
          const y = forsY + 6 + ((forsH - 8) * d) / FD, y2 = forsY + 6 + ((forsH - 8) * (d + 1)) / FD, o = fw / (1 << (d + 2));
          for (let i = 0; i < 1 << d; i++) { const x = j * fw + (fw * (i + 0.5)) / (1 << d); b.moveTo(x - o, y2); b.lineTo(x, y); b.lineTo(x + o, y2); }
          b.stroke();
        }
      }
      const diff = fraction - shown;
      shown = diff < 0 || f.reduced ? fraction : shown + Math.min(diff, Math.max(0.002, diff * 0.1));
      ctx.clearRect(0, 0, w, h); if (back) ctx.drawImage(back, 0, 0, w, h);
      ctx.lineJoin = 'bevel';
      const p = shown * (LAYERS + 1), r = rng(seedOf(seed) ^ 99), fp = Math.min(1, p) * FORS;

      for (let j = 0; j < FORS; j++) {
        let i = Math.floor(r() * (1 << FD));
        const lit = Math.max(0, Math.min(1, fp - j)); if (lit <= 0) continue;
        const steps = Math.floor(lit * FD + 1e-6), at = (d: number, n: number): [number, number] => [j * fw + (fw * (n + 0.5)) / (1 << d), forsY + 6 + ((forsH - 8) * d) / FD];
        ctx.strokeStyle = rgb(690 - j * 6, 0.95); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(...at(FD, i));
        for (let d = FD - 1; d >= FD - steps; d--) { i >>= 1; ctx.lineTo(...at(d, i)); }
        ctx.stroke();
        if (steps === FD) { ctx.fillStyle = rgb(690 - j * 6); const [x, y] = at(0, 0); ctx.fillRect(x - 1.5, y - 3, 3, 3); }
      }
      // red at the bottom, violet at the top
      for (let layer = 0; layer < LAYERS; layer++) {
        const q = Math.max(0, Math.min(1, p - 1 - layer)); if (q <= 0) break;
        const t = tris[LAYERS - 1 - layer], nm = 610 - layer * 31, steps = Math.floor(q * H + 1e-6), sib: [number, number][] = [];
        let i = t.leaf; ctx.strokeStyle = rgb(nm); ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(...node(t, H, i));
        for (let d = H - 1; d >= H - steps; d--) { sib.push(node(t, d + 1, i ^ 1)); i >>= 1; ctx.lineTo(...node(t, d, i)); }
        ctx.stroke(); ctx.fillStyle = rgb(nm, 0.85); for (const [x, y] of sib) ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
        if (steps === H) { const [x, y] = node(t, 0, 0); ctx.fillStyle = '#ECE5D3'; ctx.beginPath(); ctx.arc(x, y, layer === LAYERS - 1 ? 5 : 2.6, 0, 7); ctx.fill(); }
      }
      return Math.abs(fraction - shown) > 0.0005;
    },
  };
}
