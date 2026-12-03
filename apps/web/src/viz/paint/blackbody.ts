import { BAYER8, fontOf, type Painter } from './canvas';
import { planck, rayleighJeans, wavelengthToRGB, wienPeak } from './spectrum';

export const T_MIN = 2500, T_MAX = 9500;
const LO = 90, HI = 2100;

export interface BlackbodyState { target: number; shown: number; hover: boolean; onShown?: (T: number) => void }
export interface BlackbodyPainter extends Painter { xToT(x: number, w: number): number }

/**
 * Planck's law drawn in counted cells. Each column of light is a stack of whole squares: nothing is shaded in between.
 * The classical curve is dashed and leaves through the top of the plate.
 */
export function blackbodyPainter(s: BlackbodyState): BlackbodyPainter {
  let heights: Float32Array = new Float32Array(0);
  const FOOT = 46, HEAD = 10;
  const peakFrac = (T: number) => 0.24 + 0.58 * Math.pow((T - T_MIN) / (T_MAX - T_MIN), 0.8);
  return {
    xToT(x, w) { const nm = Math.max(120, LO + (x / w) * (HI - LO)); return Math.max(T_MIN, Math.min(T_MAX, 2.897771955e6 / nm)); },
    frame(ctx, f) {
      const { w, h } = f, ph = h - FOOT - HEAD, y0 = h - FOOT, small = w < 620;
      const cell = small ? 4 : 6, cols = Math.floor(w / cell);
      if (heights.length !== cols) heights = new Float32Array(cols).fill(-1);
      const diff = s.target - s.shown;
      if (f.reduced || Math.abs(diff) < 5) s.shown = s.target;
      else s.shown += Math.sign(diff) * Math.min(Math.abs(diff), Math.max(6, Math.abs(diff) * 0.14));
      const T = s.shown; s.onShown?.(T);
      const lp = wienPeak(T), scale = (ph * peakFrac(T)) / planck(lp, T);
      const X = (nm: number) => ((nm - LO) / (HI - LO)) * w;
      ctx.clearRect(0, 0, w, h);

      let moving = Math.abs(s.target - s.shown) > 1;
      const full = Math.floor(ph / cell);
      for (let i = 0; i < cols; i++) {
        const nm = LO + ((i + 0.5) / cols) * (HI - LO);
        const want = Math.min(full, (planck(nm, T) * scale) / cell);
        if (heights[i] < 0) heights[i] = f.reduced ? want : 0;
        const d = want - heights[i];
        if (f.reduced) heights[i] = want;
        else { heights[i] += Math.sign(d) * Math.min(Math.abs(d), Math.max(0.35, Math.abs(d) * 0.16)); if (Math.abs(d) > 0.02) moving = true; }
        const n = Math.round(heights[i]), vis = nm >= 378 && nm <= 760;
        const [r, g, b] = wavelengthToRGB(Math.max(381, Math.min(776, nm)));
        for (let j = 0; j < n; j++) {
          const x = i * cell, y = y0 - (j + 1) * cell;
          if (vis) { ctx.fillStyle = `rgba(${r},${g},${b},${0.45 + 0.55 * ((j + 1) / Math.max(1, n))})`; ctx.fillRect(x, y, cell - 1, cell - 1); }
          else {
            // invisible light: a Bayer screen that thins out away from the visible band
            const far = nm < 378 ? (378 - nm) / 160 : (nm - 760) / 1100;
            if (BAYER8[j & 7][i & 7] < 0.74 - 0.62 * Math.min(1, far)) { ctx.fillStyle = 'rgba(226,234,250,.42)'; const q = small ? 1.4 : 2; ctx.fillRect(x + 1, y + 1, q, q); }
          }
        }
      }

      // the Wien locus, hairline
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(226,234,250,.55)'; ctx.setLineDash([1, 4]); ctx.beginPath();
      for (let t = T_MIN; t <= T_MAX; t += 100) { const x = X(wienPeak(t)), y = y0 - ph * peakFrac(t); if (t === T_MIN) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke(); ctx.setLineDash([]);

      ctx.strokeStyle = 'rgba(226,234,250,.95)'; ctx.lineWidth = 1.4; ctx.beginPath();
      for (let px = 0; px <= w; px += 2) { const nm = LO + (px / w) * (HI - LO), y = y0 - planck(nm, T) * scale; if (px === 0) ctx.moveTo(px, y); else ctx.lineTo(px, y); }
      ctx.stroke();

      // the classical answer
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, y0); ctx.clip();
      ctx.strokeStyle = '#E2674A'; ctx.lineWidth = 1.5; ctx.setLineDash([7, 6]); ctx.beginPath();
      let first = true, exitX = 0;
      for (let px = w; px >= 0; px -= 2) { const nm = LO + (px / w) * (HI - LO), y = y0 - rayleighJeans(nm, T) * scale; if (first) ctx.moveTo(px, y); else ctx.lineTo(px, y); first = false; if (y < 0) { exitX = px; break; } }
      ctx.stroke(); ctx.restore();

      ctx.strokeStyle = 'rgba(226,234,250,.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, y0 + 0.5); ctx.lineTo(w, y0 + 0.5); ctx.stroke();
      ctx.font = `11px ${fontOf(ctx.canvas, '--mono')}`; ctx.textBaseline = 'top'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(226,234,250,.8)';
      for (let nm = 100; nm <= HI; nm += 100) {
        const x = Math.round(X(nm)) + 0.5, M = nm % 500 === 0;
        ctx.strokeStyle = 'rgba(226,234,250,.5)'; ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y0 + (M ? 9 : 5)); ctx.stroke();
        if (M) { const t = nm === 2000 ? '2000 nm' : String(nm), half = ctx.measureText(t).width / 2; ctx.fillText(t, Math.min(x, w - half - 4), y0 + 14); }
      }
      ctx.font = `italic ${small ? 15 : 18}px ${fontOf(ctx.canvas, '--body')}`; ctx.textAlign = 'left'; ctx.fillStyle = '#8FB0FF';
      if (exitX) { const label = 'Rayleigh and Jeans', tw = ctx.measureText(label).width; const right = exitX + 14 + tw < w - 4; ctx.fillText(label, right ? exitX + 14 : exitX - 14 - tw, 4); }

      // the handle sits on the peak
      const hx = X(lp), hy = y0 - ph * peakFrac(T);
      ctx.strokeStyle = 'rgba(226,234,250,.9)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(hx, hy + 9); ctx.lineTo(hx, y0 + 9); ctx.stroke();
      ctx.fillStyle = '#0F0E0C'; ctx.beginPath(); ctx.arc(hx, hy, s.hover ? 10 : 8, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#EAF0FA'; ctx.beginPath(); ctx.arc(hx, hy, 2.4, 0, 7); ctx.fill();
      return moving;
    },
  };
}
