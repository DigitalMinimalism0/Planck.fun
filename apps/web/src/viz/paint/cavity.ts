import { rng, type Painter } from './canvas';
import { planck, rgb, blackbodyRGB } from './spectrum';

interface Photon { x: number; y: number; vx: number; vy: number; nm: number; trail: number[]; out: boolean }

/**
 * Cross-section of the cavity: grain-shaded wall, crisp ellipses, one small aperture.
 * Photons leave the wall in a random direction, as Lambert says they should. Colour follows temperature.
 */
export function cavityPainter(get: () => { T: number; sealed: boolean; count?: number }): Painter {
  let wall: HTMLCanvasElement | null = null, ps: Photon[] = [], R = 0, cx = 0, cy = 0, lastT = 0;
  const rand = rng(1900), AP = 0.1; // half-angle of the aperture, centred on the right
  const pickNm = (T: number) => { // rejection-sample Planck's law inside the visible range
    let m = 0; for (let n = 385; n < 745; n += 15) m = Math.max(m, planck(n, T));
    for (let i = 0; i < 40; i++) { const nm = 385 + rand() * 360; if (rand() * m < planck(nm, T)) return nm; }
    return 620;
  };
  const spawn = (T: number): Photon => { const a = rand() * 6.2832, r = Math.sqrt(rand()) * R * 0.8, b = rand() * 6.2832; return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a), vx: Math.cos(b), vy: Math.sin(b), nm: pickNm(T), trail: [], out: false }; };
  return {
    resize(_c, f) {
      const { w, h } = f; R = Math.min(w * 0.36, h * 0.39); cx = w / 2; cy = h / 2; ps = [];
      const gs = 1.25, gw = Math.ceil(w / gs), gh = Math.ceil(h / gs), rr = rng(53), Ro = R * 1.2;
      wall = document.createElement('canvas'); wall.width = gw; wall.height = gh;
      const b = wall.getContext('2d')!, im = b.createImageData(gw, gh);
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const dx = x * gs - cx, dy = y * gs - cy, d = Math.hypot(dx, dy), an = Math.atan2(dy, dx);
        let v = 0;
        if (d > R && d < Ro && Math.abs(an) > AP * (1 - (0.35 * (d - R)) / (Ro - R))) { const u = (d - R) / (Ro - R), light = 0.5 + 0.5 * Math.cos(an + 2.2); v = 0.16 + 0.5 * light * (1 - Math.abs(u - 0.4)) + 0.3 * Math.pow(u, 6); }
        else if (d <= R) v = 0.03 + 0.1 * Math.pow(d / R, 9);
        else if (d >= Ro) v = 0.1 * Math.exp(-(d - Ro) / (R * 0.14));
        if (rr() < v) { const i = (y * gw + x) * 4; im.data[i] = 236; im.data[i + 1] = 229; im.data[i + 2] = 211; im.data[i + 3] = 150 + rr() * 80; }
      }
      b.putImageData(im, 0, 0);
    },
    frame(ctx, f) {
      const { w, h } = f, { T, sealed, count = 46 } = get(), n = Math.min(count, w < 480 ? 26 : count);
      if (T !== lastT) { for (const p of ps) p.nm = pickNm(T); lastT = T; }
      while (ps.length < n) ps.push(spawn(T));
      ps.length = n;
      ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, w, h);
      if (wall) { ctx.imageSmoothingEnabled = false; ctx.drawImage(wall, 0, 0, w, h); }
      const [cr, cg, cb] = blackbodyRGB(T), g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
      g.addColorStop(0, `rgba(${cr},${cg},${cb},.13)`); g.addColorStop(1, `rgba(${cr},${cg},${cb},.02)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
      // hard geometry over soft matter
      ctx.strokeStyle = 'rgba(236,229,211,.85)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, R, AP, 6.2832 - AP); ctx.stroke();
      ctx.strokeStyle = 'rgba(236,229,211,.45)'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.ellipse(cx, cy, R, R * 0.23, 0, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(cx, cy, R * 0.23, R, 0, 0, 7); ctx.stroke();
      ctx.setLineDash([2, 5]); ctx.beginPath(); ctx.moveTo(cx - R * 1.35, cy); ctx.lineTo(cx + R * 1.6, cy); ctx.stroke(); ctx.setLineDash([]);
      if (sealed) { ctx.strokeStyle = '#E2674A'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, R * 1.1, -AP * 0.8, AP * 0.8); ctx.stroke(); }

      const warm = f.reduced && ps[0]?.trail.length === 0, steps = warm ? 260 : 1, sp = f.reduced ? 0 : R * 0.00075 * f.dt;
      ctx.globalCompositeOperation = 'lighter';
      for (let pi = 0; pi < ps.length; pi++) {
        const p = ps[pi];
        for (let s = 0; s < steps; s++) {
          const d = warm ? R * 0.012 : sp; p.x += p.vx * d; p.y += p.vy * d;
          const dx = p.x - cx, dy = p.y - cy, r = Math.hypot(dx, dy);
          if (!p.out && r >= R) {
            if (!sealed && Math.abs(Math.atan2(dy, dx)) < AP) p.out = true;
            else { // diffuse re-emission from the wall
              const nx = -dx / r, ny = -dy / r, th = Math.asin(2 * rand() - 1), c = Math.cos(th), si = Math.sin(th);
              p.x = cx - nx * (R - 0.5); p.y = cy - ny * (R - 0.5); p.vx = nx * c - ny * si; p.vy = nx * si + ny * c; p.nm = pickNm(T);
              p.trail.push(p.x, p.y); if (p.trail.length > 6) p.trail.splice(0, 2);
            }
          }
          if (p.out && r > R * 1.9) { ps[pi] = spawn(T); break; }
        }
        const pts = [...p.trail, p.x, p.y];
        for (let i = 0; i + 3 < pts.length; i += 2) { const age = (pts.length - i) / 2, head = i + 4 >= pts.length; ctx.strokeStyle = rgb(p.nm, head ? 0.75 : 0.34 / age); ctx.lineWidth = head ? 1.1 : 0.7; ctx.beginPath(); ctx.moveTo(pts[i], pts[i + 1]); ctx.lineTo(pts[i + 2], pts[i + 3]); ctx.stroke(); }
        ctx.fillStyle = rgb(p.nm); ctx.fillRect(p.x - 1.4, p.y - 1.4, 2.8, 2.8);
      }
      ctx.globalCompositeOperation = 'source-over';
      return !f.reduced;
    },
  };
}
