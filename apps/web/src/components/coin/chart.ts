import { fontOf, type Painter } from '@/viz/paint/canvas';

/** [seconds, market cap in SOL, volume in SOL] */
export type Point = [number, number, number];
export interface Candle { t: number; o: number; h: number; l: number; c: number; v: number }
export const RANGES = { '1H': 3600, '6H': 21_600, '24H': 86_400, All: 0 } as const;
export type Range = keyof typeof RANGES;

/** The points inside a range, starting with the last value known before it and ending now. */
export function windowOf(points: Point[], range: Range, now: number): { pts: Point[]; from: number; to: number } {
  // A coin that is younger than the range fills the chart: the window starts just before its first trade.
  const span = RANGES[range], all = Math.min(points[0]?.[0] ?? now, now - 600), from = span ? Math.max(now - span, all - Math.round((now - all) * 0.04)) : all;
  const inside = points.filter((p) => p[0] >= from), before = points.filter((p) => p[0] < from).at(-1);
  const pts: Point[] = [...(before ? [[from, before[1], 0] as Point] : []), ...inside];
  if (pts.length) pts.push([Math.max(now, pts[pts.length - 1][0]), pts[pts.length - 1][1], 0]);
  return { pts, from, to: now };
}

export function candlesOf(pts: Point[], from: number, to: number): Candle[] {
  const size = [60, 300, 900, 3600, 14_400, 86_400].find((s) => (to - from) / s <= 96) ?? 604_800, out: Candle[] = [];
  for (const [t, cap, v] of pts) {
    const b = Math.floor(t / size) * size, last = out[out.length - 1];
    if (last && last.t === b) { last.h = Math.max(last.h, cap); last.l = Math.min(last.l, cap); last.c = cap; last.v += v; }
    else { const o = last ? last.c : cap; out.push({ t: b, o, h: Math.max(o, cap), l: Math.min(o, cap), c: cap, v }); }
  }
  return out;
}

export interface ChartState { /** changes when another view is asked for */ view: string; pts: Point[]; from: number; to: number; candles: boolean; hover: number | null; money: (sol: number) => string; onHover: (p: { t: number; cap: number } | null) => void }

function ticks(lo: number, hi: number): number[] {
  const raw = (hi - lo) / 4 || 1, mag = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? raw, out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
  return out;
}

export function chartPainter(get: () => ChartState): Painter {
  let seen: number | null = null, view = '', open = 1;
  return {
    frame(ctx, f) {
      const s = get(), { w, h } = f; ctx.clearRect(0, 0, w, h);
      if (s.pts.length < 2) return;
      if (s.view !== view) { view = s.view; open = 0; }
      open = f.reduced ? 1 : Math.min(1, open + f.dt / 560);
      const R = 62, B = 26, W = w - R, H = h - B, vols = H * 0.16;
      const cs = candlesOf(s.pts, s.from, s.to);
      let lo = Math.min(...s.pts.map((p) => p[1])), hi = Math.max(...s.pts.map((p) => p[1]));
      const pad = Math.max((hi - lo) * 0.14, hi * 0.01); lo -= pad; hi += pad;
      const x = (t: number) => ((t - s.from) / Math.max(1, s.to - s.from)) * W, y = (v: number) => 8 + (1 - (v - lo) / (hi - lo)) * (H - 16 - vols);
      ctx.font = `12px ${fontOf(ctx.canvas, '--body')}`; ctx.textBaseline = 'middle';
      for (const v of ticks(lo, hi)) {
        const yy = Math.round(y(v)) + 0.5; if (yy < 6 || yy > H - 8) continue;
        ctx.strokeStyle = '#E7E8FA'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(W, yy); ctx.stroke();
        ctx.fillStyle = '#5A5E86'; ctx.textAlign = 'left'; ctx.fillText(s.money(v), W + 8, yy);
      }
      const span = s.to - s.from, label = (t: number) => { const d = new Date(t * 1000); return span > 172_800 ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); };
      ctx.fillStyle = '#5A5E86'; ctx.textAlign = 'center';
      const n = w < 480 ? 3 : 5; for (let i = 0; i < n; i++) { const t = s.from + (span * (i + 0.5)) / n; ctx.fillText(label(t), x(t), h - 9); }

      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W * (1 - (1 - open) ** 3) + (open < 1 ? 0 : R), h); ctx.clip();
      const first = s.pts[0][1], last = s.pts[s.pts.length - 1][1], up = last >= first, col = up ? '#0B7A4B' : '#C52A3E';
      // volume as dots
      const vm = Math.max(...cs.map((c) => c.v), 1e-9), cw = cs.length > 1 ? Math.max(2, Math.min(14, W / Math.max(24, cs.length))) : 8;
      for (const c of cs) { if (!c.v) continue; const n2 = Math.max(1, Math.round((c.v / vm) * (vols / 4))); ctx.fillStyle = c.c >= c.o ? 'rgba(11,122,75,.45)' : 'rgba(197,42,62,.45)'; const cx = Math.min(W - 3, Math.max(3, x(c.t) + cw / 2)); for (let k = 0; k < n2; k++) ctx.fillRect(cx - 1.5, H - 5 - k * 4, 3, 3); }
      if (s.candles) {
        for (const c of cs) {
          const g = c.c >= c.o, cx = Math.min(W - cw / 2, Math.max(cw / 2, x(c.t) + cw / 2)); ctx.strokeStyle = ctx.fillStyle = g ? '#0B7A4B' : '#C52A3E'; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(cx, y(c.h)); ctx.lineTo(cx, y(c.l)); ctx.stroke();
          const a = y(Math.max(c.o, c.c)), b = y(Math.min(c.o, c.c)); ctx.fillRect(cx - cw * 0.36, a, cw * 0.72, Math.max(1.5, b - a));
        }
      } else {
        const p = new Path2D(); s.pts.forEach(([t, v], i) => (i ? p.lineTo(x(t), y(v)) : p.moveTo(x(t), y(v))));
        const area = new Path2D(p); area.lineTo(W, H - 2); area.lineTo(x(s.pts[0][0]), H - 2); area.closePath();
        ctx.save(); ctx.clip(area); ctx.fillStyle = up ? 'rgba(11,122,75,.34)' : 'rgba(197,42,62,.3)'; ctx.beginPath();
        const top = y(hi - pad); // cells shrink as they fall
        for (let yy = 3; yy < H; yy += 6) for (let xx = 3; xx < W; xx += 6) { const r = 1.9 * Math.max(0, 1 - (yy - top) / (H - top)) ** 1.1; if (r > 0.25) ctx.rect(xx - r, yy - r, r * 2, r * 2); }
        ctx.fill(); ctx.restore();
        ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke(p);
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(W - 1, y(last), 3.5, 0, 6.2832); ctx.fill();
      }
      ctx.restore();
      const yl = y(last); ctx.font = `600 12px ${fontOf(ctx.canvas, '--body')}`; const t = s.money(last), tw = ctx.measureText(t).width + 12;
      ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(W + 4, yl - 10, tw, 20, 2); ctx.fill(); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText(t, W + 10, yl + 0.5);

      const hv = s.hover !== null && s.hover <= W ? s.hover : null;
      if (hv !== null) {
        const tt = s.from + (hv / W) * span, pt = s.pts.filter((q) => q[0] <= tt).at(-1) ?? s.pts[0], yy = y(pt[1]);
        ctx.strokeStyle = '#0C0E2B'; ctx.lineWidth = 1; ctx.setLineDash([2, 4]); ctx.beginPath(); ctx.moveTo(hv, 0); ctx.lineTo(hv, H); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = '#1B1FB0'; ctx.beginPath(); ctx.arc(hv, yy, 4, 0, 6.2832); ctx.fill();
        if (seen !== hv) { seen = hv; const v = { t: tt, cap: pt[1] }; queueMicrotask(() => s.onHover(v)); }
      } else if (seen !== null) { seen = null; queueMicrotask(() => s.onHover(null)); }
      return open < 1;
    },
  };
}
