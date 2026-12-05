'use client';
import { useEffect, useRef, useState } from 'react';

const KIND = {
  hero: { cols: 384, rows: 160, coin: [188, 74] as [number, number] },
  'hero-s': { cols: 130, rows: 186, coin: [61, 51] as [number, number] },
};
/** The picture in the hero. Without WebGL, or with reduced motion, it is simply the picture. */
export function HeroArt({ kind }: { kind: keyof typeof KIND }) {
  const cv = useRef<HTMLCanvasElement>(null), [live, setLive] = useState(false), k = KIND[kind];
  useEffect(() => {
    const c = cv.current;
    if (!c || !c.offsetWidth || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let on = true, stop = () => {};
    const run = async () => {
      const img = new Image(); img.src = `/art/${kind}-map.webp`;
      const [{ mountPrint }] = await Promise.all([import('./paint/print'), img.decode()]);
      if (on) stop = mountPrint(c, img, k, () => setLive(true));
    };
    // The still picture is there already. The live one starts when the page has loaded and has nothing else to do,
    // so that it never competes with the board for the first second.
    const start = () => { if (on) void run().catch(() => {}); };
    let t = 0;
    const idle = () => { t = window.setTimeout(() => { if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 2000 }); else start(); }, 600); };
    if (document.readyState === 'complete') idle(); else window.addEventListener('load', idle, { once: true });
    return () => { on = false; clearTimeout(t); window.removeEventListener('load', idle); stop(); };
  }, [kind, k]);
  return <div className={`heroart heroart--${kind}`} aria-hidden="true"><img src={`/art/${kind}.webp`} alt="" width={k.cols * 3} height={k.rows * 3} fetchPriority="high" /><canvas ref={cv} data-live={live || undefined} /></div>;
}
