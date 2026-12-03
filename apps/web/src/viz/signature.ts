import { fontOf, rng, seedOf, type Painter } from './canvas';
import { wavelengthToRGB } from './spectrum';
import type { SpectralLine } from '@planck/crypto';

export interface SignatureOptions { digest: string; lines: SpectralLine[]; scale?: boolean; quiet?: boolean }

/** Emission lines on a dim continuum, exposed on glass: streaks from dust on the slit, grain, overexposed cores. */
export function signaturePainter(get: () => SignatureOptions): Painter {
  let exposure = 1, from = '', fresh = true;
  return {
    frame(ctx, f) {
      const { digest, lines, scale, quiet } = get();
      if (digest !== from) { exposure = fresh && quiet ? 1 : 0; from = digest; fresh = false; }
      exposure = f.reduced ? 1 : Math.min(1, exposure + f.dt / 900);
      const e = exposure < 1 ? Math.floor(exposure * 12) / 12 : 1; // stepped, like a shutter
      const { w, h } = f, foot = scale ? 32 : 0, H = h - foot;
      ctx.fillStyle = '#0B0A09'; ctx.fillRect(0, 0, w, h);
      const lo = 380, hi = 750, per = (hi - lo) / w;
      const step = 1 / f.dpr, floor = 0.75 * per; // never thinner than a pixel
      for (let x = 0; x < w; x += step) {
        const nm = lo + x * per, [r, g, b] = wavelengthToRGB(nm);
        let core = 0, halo = 0;
        for (const l of lines) {
          const s = Math.max(floor, l.width * 0.34), d = Math.abs(nm - l.wavelength);
          if (d < 40) { core += l.intensity * Math.exp(-(d * d) / (2 * s * s)); halo += l.intensity * Math.exp(-d / (s * 5)); }
        }
        const base = 0.13 + 0.02 * Math.sin(nm * 0.11), v = Math.min(1, base + (core + halo * 0.2) * e), hot = Math.max(0, core * e - 0.62) * 1.4;
        ctx.fillStyle = `rgb(${Math.min(255, r * v + 235 * hot) | 0},${Math.min(255, g * v + 228 * hot) | 0},${Math.min(255, b * v + 210 * hot) | 0})`;
        ctx.fillRect(x, 0, step + 0.1, H);
      }
      const r = rng(seedOf(digest || 'x'));
      for (let i = 0, n = Math.max(3, H / 14); i < n; i++) { ctx.fillStyle = `rgba(8,7,6,${0.12 + r() * 0.35})`; ctx.fillRect(0, r() * H, w, 0.5 + r() * 1.1); }
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(11,10,9,.85)'); g.addColorStop(0.1, 'rgba(11,10,9,0)'); g.addColorStop(0.9, 'rgba(11,10,9,0)'); g.addColorStop(1, 'rgba(11,10,9,.85)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, H);
      for (let i = 0, n = Math.min(9000, (w * H) / 16); i < n; i++) { ctx.fillStyle = r() > 0.5 ? 'rgba(0,0,0,.2)' : 'rgba(236,229,211,.045)'; ctx.fillRect(r() * w, r() * H, 1, 1); }
      if (scale) {
        ctx.font = `11px ${fontOf(ctx.canvas, '--mono')}`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        const big = w < 560 ? 100 : 50;
        for (let nm = 380; nm <= 750; nm += 10) {
          const x = Math.round((nm - lo) / per) + 0.5;
          ctx.strokeStyle = 'rgba(236,229,211,.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, H + 3); ctx.lineTo(x, H + (nm % 50 === 0 ? 11 : 6)); ctx.stroke();
          if (nm % big === 0 && nm < 750) { ctx.fillStyle = 'rgba(236,229,211,.8)'; ctx.fillText(nm === 700 ? '700 nm' : String(nm), x, H + 16); }
        }
      }
      return exposure < 1;
    },
  };
}
