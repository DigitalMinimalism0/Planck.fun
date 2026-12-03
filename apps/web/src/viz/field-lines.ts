import { rng } from './canvas';

/** Field lines as SVG paths, computed on the server. The line shakes slightly, as a pen does. */
export interface Charge { x: number; y: number; q: number }
export interface FieldLine { d: string; arrow: { x: number; y: number; a: number } | null }
export interface FieldOptions { perCharge?: number; box: [number, number, number, number]; seed?: number; shake?: number; step?: number }

export function fieldLines(charges: Charge[], o: FieldOptions): FieldLine[] {
  const r = rng(o.seed ?? 4), [x0, y0, x1, y1] = o.box, step = o.step ?? 5, shake = o.shake ?? 0.35, N = o.perCharge ?? 24, out: FieldLine[] = [], pad = 60;
  const E = (x: number, y: number): [number, number] => {
    let ex = 0, ey = 0;
    for (const c of charges) { const dx = x - c.x, dy = y - c.y, d2 = dx * dx + dy * dy + 1e-6, d3 = d2 * Math.sqrt(d2); ex += (c.q * dx) / d3; ey += (c.q * dy) / d3; }
    const m = Math.hypot(ex, ey) || 1; return [ex / m, ey / m];
  };
  const trace = (sx: number, sy: number, dir: 1 | -1) => {
    const pts: [number, number][] = [[sx, sy]]; let x = sx, y = sy;
    for (let i = 0; i < 900; i++) {
      const [a, b] = E(x, y), [c, e] = E(x + a * step * 0.5 * dir, y + b * step * 0.5 * dir);
      x += c * step * dir; y += e * step * dir;
      pts.push([x + (r() - 0.5) * shake, y + (r() - 0.5) * shake]);
      if (x < x0 - pad || x > x1 + pad || y < y0 - pad || y > y1 + pad) break;
      if (charges.some((q) => q.q * dir < 0 && Math.hypot(x - q.x, y - q.y) < 7)) break;
    }
    return pts;
  };
  const hasPlus = charges.some((k) => k.q > 0);
  for (const c of charges) for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * 6.2832, dir = c.q > 0 ? 1 : -1, p = trace(c.x + Math.cos(a) * 8, c.y + Math.sin(a) * 8, dir);
    if (c.q < 0 && hasPlus) { const end = p[p.length - 1]; if (charges.some((k) => k.q > 0 && Math.hypot(end[0] - k.x, end[1] - k.y) < 14)) continue; } // already drawn from the other side
    out.push(pack(dir < 0 ? p.reverse() : p));
  }
  return out;
}

function pack(p: [number, number][]): FieldLine {
  let d = '';
  for (let i = 0; i < p.length; i += 3) d += `${d ? 'L' : 'M'}${p[i][0].toFixed(1)} ${p[i][1].toFixed(1)}`;
  const e = p[p.length - 1]; d += `L${e[0].toFixed(1)} ${e[1].toFixed(1)}`;
  if (p.length < 14) return { d, arrow: null };
  const m = Math.min(p.length - 5, Math.max(8, Math.floor(p.length * 0.46))), [ax, ay] = p[m - 4], [bx, by] = p[m + 4];
  return { d, arrow: { x: p[m][0], y: p[m][1], a: (Math.atan2(by - ay, bx - ax) * 180) / Math.PI } };
}
