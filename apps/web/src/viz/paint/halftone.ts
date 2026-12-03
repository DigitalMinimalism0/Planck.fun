import { BAYER8, INK, rng, seedOf, type Painter } from './canvas';

/** Darkness of a picture, cell by cell: 0 is paper, 1 is full ink. */
export interface Field { n: number; v: Float32Array }

export function fieldFromImage(img: HTMLImageElement, n: number): Field | null {
  const c = document.createElement('canvas'); c.width = c.height = n;
  const x = c.getContext('2d', { willReadFrequently: true })!; x.fillStyle = '#fff'; x.fillRect(0, 0, n, n);
  const iw = img.naturalWidth || 400, ih = img.naturalHeight || 400, s = Math.min(iw, ih);
  x.imageSmoothingQuality = 'high'; x.drawImage(img, (iw - s) / 2, (ih - s) / 2, s, s, 0, 0, n, n);
  let d: Uint8ClampedArray; try { d = x.getImageData(0, 0, n, n).data; } catch { return null; } // tainted: gateway without CORS
  const v = new Float32Array(n * n); let lo = 1, hi = 0;
  for (let i = 0; i < n * n; i++) { const l = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255; v[i] = l; if (l < lo) lo = l; if (l > hi) hi = l; }
  const span = Math.max(0.15, hi - lo);
  for (let i = 0; i < v.length; i++) { let q = 1 - (v[i] - lo) / span; q = q < 0 ? 0 : q > 1 ? 1 : q; v[i] = q * q * (3 - 2 * q) * 0.6 + q * 0.4; }
  return { n, v };
}

/** When there is no image: a diffraction plate grown from the digest. */
export function fieldFromDigest(digest: string, n: number): Field {
  const r = rng(seedOf(digest || 'none'));
  const rings = Array.from({ length: 5 }, () => ({ rad: 0.2 + r() * 0.78, w: 0.014 + r() * 0.035, k: 2 + Math.floor(r() * 5), ph: r() * 6.2832, a: 0.4 + r() * 0.6 }));
  const v = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (x + 0.5) / n - 0.5, dy = (y + 0.5) / n - 0.5, d = Math.hypot(dx, dy) * 2, an = Math.atan2(dy, dx);
    let q = 0.22 * Math.exp(-d * 1.6);
    for (const g of rings) q += g.a * Math.exp(-((d - g.rad) ** 2) / (2 * g.w * g.w)) * (0.35 + 0.65 * Math.abs(Math.cos(an * g.k * 0.5 + g.ph)));
    if (d < 0.1) q = 0; else if (d < 0.14) q = 0.9;
    v[y * n + x] = Math.min(1, q);
  }
  return { n, v };
}

/** Ink on paper. Dots grow with darkness; the grid itself never quite disappears. */
export function halftonePainter(get: () => Field | null, color = INK): Painter {
  return {
    frame(ctx, f) {
      const field = get(); ctx.clearRect(0, 0, f.w, f.h); if (!field) return;
      const { n, v } = field, c = f.w / n; ctx.fillStyle = color; ctx.beginPath();
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const q = Math.max(0, Math.min(1, v[y * n + x] + (BAYER8[y & 7][x & 7] - 0.5) * 0.16));
        const rad = Math.max(c * 0.085, Math.sqrt(q) * c * 0.66), px = (x + 0.5) * c, py = (y + 0.5) * c;
        if (rad < c * 0.17) ctx.rect(px - rad, py - rad, rad * 2, rad * 2);
        else { ctx.moveTo(px + rad, py); ctx.arc(px, py, rad, 0, 6.2832); }
      }
      ctx.fill();
    },
  };
}
