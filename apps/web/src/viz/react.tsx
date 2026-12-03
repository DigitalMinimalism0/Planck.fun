'use client';
import { useEffect, useRef, type RefObject } from 'react';
import { mountCanvas, type Mounted, type Painter } from './paint/canvas';

/** Mounts a painter once. Every React render asks it for a new frame, so painters read live props through a ref. */
export function usePainter(make: () => Painter, maxDpr?: number): RefObject<HTMLCanvasElement | null> {
  const ref = useRef<HTMLCanvasElement>(null), m = useRef<Mounted | null>(null), mk = useRef(make);
  useEffect(() => {
    if (!ref.current) return;
    m.current = mountCanvas(ref.current, mk.current(), maxDpr);
    let on = true; void document.fonts?.ready.then(() => on && m.current?.invalidate());
    return () => { on = false; m.current?.destroy(); m.current = null; };
  }, [maxDpr]);
  useEffect(() => { m.current?.invalidate(); });
  return ref;
}

/** Latest value in a ref, for painters. */
export function useLive<T>(value: T): RefObject<T> { const r = useRef(value); r.current = value; return r as RefObject<T>; }
