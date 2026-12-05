import { rng, seedOf, type Painter } from './canvas';

/** 67 hash chains of 15 steps. A bead is a hash; the signature stops each chain at its own digit. */
export function wotsPainter(get: () => { chain: number; seed: string }): Painter {
  let shown = get().chain >= 66 ? get().chain : -1; // a finished signature is shown whole, never replayed
  return {
    frame(ctx, f) {
      const { w, h } = f, { chain, seed } = get();
      shown = chain < shown || f.reduced ? chain : Math.min(chain, shown + Math.max(0.2, (chain - shown) * 0.2));
      ctx.clearRect(0, 0, w, h);
      const r = rng(seedOf(seed)), cw = w / 67, ch = (h - 8) / 15;
      for (let c = 0; c < 67; c++) {
        const digit = Math.floor(r() * 16), x = cw * (c + 0.5), prog = Math.max(0, Math.min(1, shown + 1 - c)), upto = Math.round(digit * prog);
        ctx.strokeStyle = 'rgba(27,31,176,.1)'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(x, 4); ctx.lineTo(x, h - 4); ctx.stroke();
        for (let j = 0; j <= 15; j++) {
          const y = h - 4 - j * ch, lit = prog > 0 && j <= upto, s = lit ? Math.min(5, cw * 0.46) : Math.min(2, cw * 0.28);
          ctx.fillStyle = lit ? (j === upto ? '#1B1FB0' : '#8A90EE') : 'rgba(27,31,176,.2)';
          ctx.fillRect(x - s / 2, y - s / 2, s, s);
        }
        if (shown >= c) { ctx.fillStyle = '#1B1FB0'; const a = Math.min(9, cw * 0.8); ctx.fillRect(x - a / 2, h - 4 - digit * ch - 0.8, a, 1.6); }
      }
      return shown < chain;
    },
  };
}
