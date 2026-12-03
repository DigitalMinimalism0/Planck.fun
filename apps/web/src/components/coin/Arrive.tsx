'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { arriveAt } from './hop';

export function Arrive({ mint, children }: { mint: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current, r = arriveAt(mint);
    if (!el || !r || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = requestAnimationFrame(() => {
      const b = el.getBoundingClientRect(); if (!b.width) return;
      el.animate([{ transform: `translate(${r.left - b.left}px, ${r.top - b.top}px) scale(${r.width / b.width})` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    });
    return () => cancelAnimationFrame(id);
  }, [mint]);
  return <div ref={ref} className="arrive">{children}</div>;
}
