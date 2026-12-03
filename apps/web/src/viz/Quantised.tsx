'use client';
import { useEffect, useRef, useState } from 'react';
import { quantiseWord } from './paint/quantise';

/** One word of a headline resolves into whole squares, in a few mechanical steps. The real text stays in place. */
export function Quantised({ children, ratio = 25 }: { children: string; ratio?: number }) {
  const box = useRef<HTMLSpanElement>(null), word = useRef<HTMLSpanElement>(null), cv = useRef<HTMLCanvasElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    let dead = false, timer = 0;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cell = () => Math.max(3, Math.round(parseFloat(getComputedStyle(word.current!).fontSize) / ratio));
    const draw = (c: number) => { if (word.current && cv.current) quantiseWord(cv.current, word.current, children, c); };
    let final = false;
    void document.fonts.ready.then(() => {
      if (dead || !word.current) return;
      const target = cell();
      if (reduced) { draw(target); final = true; setOn(true); return; }
      const seq = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20].filter((c) => c < target); seq.push(target);
      let i = 0;
      const step = () => { if (dead) return; draw(seq[i]); setOn(true); if (++i < seq.length) timer = window.setTimeout(step, 170); else final = true; };
      timer = window.setTimeout(step, 900);
    });
    const el = box.current, again = () => { if (!final || reduced || dead) return; final = false; const c = cell(), seq = [c * 3, c * 2.4, c * 1.8, c * 1.4, c * 1.15, c].map(Math.round); let i = 0; const go = () => { if (dead) return; draw(seq[i]!); if (++i < seq.length) timer = window.setTimeout(go, 85); else final = true; }; go(); };
    el?.addEventListener('pointerenter', again);
    const ro = new ResizeObserver(() => { if (final) draw(cell()); });
    if (word.current) ro.observe(word.current);
    return () => { dead = true; clearTimeout(timer); ro.disconnect(); el?.removeEventListener('pointerenter', again); };
  }, [children, ratio]);
  return <span ref={box} className={on ? 'qw on' : 'qw'}><span ref={word} style={{ display: 'inline-block' }}>{children}</span><canvas ref={cv} aria-hidden="true" hidden={!on} /></span>;
}
