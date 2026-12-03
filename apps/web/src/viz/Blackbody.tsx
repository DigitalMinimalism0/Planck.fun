'use client';
import { useCallback, useRef, useState } from 'react';
import { blackbodyPainter, T_MAX, T_MIN, type BlackbodyPainter, type BlackbodyState } from './paint/blackbody';
import { wienPeak } from './paint/spectrum';
import { Odometer } from './Odometer';
import { usePainter } from './react';

export function Blackbody({ rest, emitted24h }: { rest: number; emitted24h: number }) {
  const [T, setT] = useState(rest);
  const s = useRef<BlackbodyState>({ target: rest, shown: rest, hover: false });
  const p = useRef<BlackbodyPainter | null>(null);
  const drag = useRef(false);
  const ref = usePainter(() => (p.current = blackbodyPainter(s.current)));
  const set = useCallback((v: number) => { const t = Math.round(v / 25) * 25; s.current.target = t; setT(t); }, []);
  const at = (e: React.PointerEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); if (p.current) set(p.current.xToT(e.clientX - r.left, r.width)); };
  return (
    <>
      <div className="fig1-top">
        <h2>Every launch <span className="it">adds heat.</span></h2>
        <div className="fig1-read">
          <dl>
            <div><dt>Temperature</dt><dd className="num"><Odometer value={String(Math.round(T))} /><small>K</small></dd></div>
            <div><dt>Brightest at</dt><dd className="num"><Odometer value={String(Math.round(wienPeak(T)))} /><small>nm</small></dd></div>
          </dl>
        </div>
      </div>
      <div className="bb">
        <canvas
          ref={ref} role="img"
          aria-label={`Black-body curve at ${Math.round(T)} kelvin. Planck's curve rises and falls; the dashed Rayleigh–Jeans curve goes to infinity at short wavelengths.`}
          onPointerDown={(e) => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); s.current.hover = true; at(e); }}
          onPointerMove={(e) => { if (drag.current) at(e); }}
          onPointerUp={() => { drag.current = false; s.current.hover = false; setT((v) => v); }}
          onPointerCancel={() => { drag.current = false; s.current.hover = false; }}
        />
      </div>
      <div className="bb-ctl">
        <p>The glow of Planck.fun at {Math.round(T).toLocaleString('en-US')} K, drawn in whole quanta.
          {T === rest ? <> {emitted24h === 0 ? 'No coin was launched in the last 24 hours, so it rests.' : emitted24h === 1 ? 'The temperature follows the one coin launched in the last 24 hours.' : `The temperature follows the ${emitted24h} coins launched in the last 24 hours.`} Drag the peak.</> : <> <button type="button" className="link" onClick={() => set(rest)}>Return to today&rsquo;s temperature</button></>}
        </p>
        <label><span className="sr-only">Temperature in kelvin</span>
          <input className="scale" type="range" min={T_MIN} max={T_MAX} step={25} value={T} aria-valuetext={`${Math.round(T)} kelvin`} onChange={(e) => set(Number(e.target.value))} />
        </label>
      </div>
    </>
  );
}
