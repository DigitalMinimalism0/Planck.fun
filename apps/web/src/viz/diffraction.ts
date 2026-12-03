import { rng, type Painter } from './canvas';

export interface DiffractionOptions { seed: number; cx?: number; cy?: number; radius?: number; cell?: number; ink?: [number, number, number]; strength?: number }

const RINGS = [
  { rad: 0.15, w: 0.012, a: 0.9, k: 4, ph: 0.4, pow: 1.5 }, { rad: 0.235, w: 0.02, a: 0.35, k: 6, ph: 0, pow: 2 },
  { rad: 0.34, w: 0.016, a: 0.6, k: 4, ph: 1.1, pow: 4 }, { rad: 0.43, w: 0.02, a: 0.8, k: 2, ph: 1.57, pow: 5 },
  { rad: 0.55, w: 0.03, a: 0.55, k: 6, ph: 0.3, pow: 3 }, { rad: 0.66, w: 0.022, a: 0.85, k: 2, ph: 1.57, pow: 3 },
  { rad: 0.78, w: 0.04, a: 0.75, k: 2, ph: 0.15, pow: 1 }, { rad: 0.9, w: 0.05, a: 0.8, k: 2, ph: 1.4, pow: 0.7 },
];

/** X-ray plate: photographic grain, dark arcs around a white centre. Drawn once. */
export function diffractionPainter(o: DiffractionOptions): Painter {
  return {
    frame(ctx, f) {
      const { w, h } = f, cell = o.cell ?? 1.4, gw = Math.ceil(w / cell), gh = Math.ceil(h / cell);
      const R = (o.radius ?? 0.5) * Math.min(w, h), cx = (o.cx ?? 0.5) * w, cy = (o.cy ?? 0.5) * h, k = o.strength ?? 1, r = rng(o.seed), [ir, ig, ib] = o.ink ?? [23, 20, 15];
      const im = ctx.createImageData(gw, gh);
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const dx = (x * cell - cx) / R, dy = (y * cell - cy) / R, d = Math.hypot(dx, dy);
        if (d > 1.75) continue;
        const an = Math.atan2(dy, dx) + 0.06 * Math.sin(d * 9);
        let q = d < 1 ? 0.05 + 0.1 * d : 0.2 * Math.exp(-(d - 1) * 5.4);
        for (const g of RINGS) { const e = (d - g.rad) / g.w; if (e > -4 && e < 4) q += g.a * Math.exp(-e * e * 0.5) * Math.pow(Math.abs(Math.cos(an * g.k * 0.5 + g.ph)), g.pow); }
        q += 0.28 * Math.exp(-((d - 0.97) ** 2) / 0.002) * (0.4 + 0.6 * Math.abs(Math.sin(an * 0.5)));
        if (d < 0.11) q = d > 0.098 ? 0.9 : 0;
        q *= 0.82 + 0.18 * Math.sin(x * 2.1) * Math.sin(y * 2.1); // woven paper
        if (r() < q * k) { const i = (y * gw + x) * 4; im.data[i] = ir; im.data[i + 1] = ig; im.data[i + 2] = ib; im.data[i + 3] = 235; }
      }
      const c = document.createElement('canvas'); c.width = gw; c.height = gh; c.getContext('2d')!.putImageData(im, 0, 0);
      ctx.clearRect(0, 0, w, h); ctx.imageSmoothingEnabled = false; ctx.drawImage(c, 0, 0, gw * cell, gh * cell);
    },
  };
}
