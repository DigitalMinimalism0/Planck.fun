'use client';
import { useEffect, useRef, useState } from 'react';
import type { Wave } from './paint/wave';

/** Two pictures of one electron: spread out as a wave, or as the cloud in an atom. */
const ART = {
  wave: { src: '/art/wave.webp', small: '/art/wave-s.webp', sw: 640, sh: 480, says: 'An electron travels as a wave. Click to measure it.' },
  cloud: { src: '/art/hero.webp', small: '/art/hero-s.webp', sw: 640, sh: 588, says: 'One electron, in every place at once. Click to measure it.' },
};
const KEEP = 24;

/** A large ink picture that moves. Without WebGL, or with reduced motion, it is simply the picture. */
export function Plate({ art }: { art: keyof typeof ART }) {
  const a = ART[art];
  const box = useRef<HTMLDivElement>(null), img = useRef<HTMLImageElement>(null), cv = useRef<HTMLCanvasElement>(null), wave = useRef<Wave | null>(null), start = useRef<() => Promise<void>>(async () => {});
  const [live, setLive] = useState(false), [busy, setBusy] = useState(false), [found, setFound] = useState<{ n: number; x: number; y: number }[]>([]), count = useRef(0);

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let on = true, going: Promise<void> | null = null, timer = 0;
    const run = async () => {
      const [{ mountWave }] = await Promise.all([import('./paint/wave'), img.current?.decode().catch(() => {})]);
      const b = box.current; if (!on || !b || !img.current?.naturalWidth || !cv.current) return;
      wave.current = mountWave(cv.current, img.current, art, {
        onReady: () => setLive(true), onRest: () => setBusy(false),
        onFound: (x, y) => setFound((f) => [...f, { n: ++count.current, x: (x / b.clientWidth) * 100, y: (y / b.clientHeight) * 100 }].slice(-KEEP)),
      });
    };
    start.current = () => (going ??= run());
    const soon = () => { timer = window.setTimeout(() => void start.current(), 2600); };
    if (document.readyState === 'complete') soon(); else window.addEventListener('load', soon, { once: true });
    return () => { on = false; clearTimeout(timer); window.removeEventListener('load', soon); wave.current?.destroy(); wave.current = null; };
  }, [art]);

  const at = (e: React.PointerEvent | React.MouseEvent) => { const r = box.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
  const click = async (e: React.MouseEvent) => { const [x, y] = at(e); await start.current(); if (wave.current?.measure(x, y)) setBusy(true); };
  const n = count.current;

  return (
    <>
      <div className={`cv shot shot--${art}`} ref={box} onClick={(e) => void click(e)} data-live={live || undefined}
        onPointerMove={(e) => { void start.current(); wave.current?.move(...at(e)); }} onPointerLeave={() => wave.current?.leave()} onPointerUp={(e) => { if (e.pointerType !== 'mouse') wave.current?.leave(); }} onPointerCancel={() => wave.current?.leave()}>
        <div className="film">
          <picture><source media="(max-width: 700px)" srcSet={a.small} width={a.sw} height={a.sh} /><img ref={img} src={a.src} width={1536} height={1024} alt="" fetchPriority="high" /></picture>
          {art === 'cloud' ? <i className="halo" hidden={busy} /> : <i className="point" hidden={busy || n > 0} />}
        </div>
        <canvas ref={cv} aria-hidden="true" />
        {found.map((f) => <i key={f.n} className="found" style={{ left: `${f.x}%`, top: `${f.y}%` }} />)}
      </div>
      <p className="cap" aria-hidden="true">{busy ? 'Measured: one electron, one place.' : n ? `Found ${n === 1 ? 'once' : `${n} times`}. Never in two places.` : a.says}</p>
    </>
  );
}
