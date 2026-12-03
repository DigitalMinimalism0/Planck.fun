'use client';
import { useEffect, useRef, type ReactNode } from 'react';

/** Marks a number for a moment when it goes up or down. */
export function Flash({ value, children }: { value: number | null; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null), was = useRef(value);
  useEffect(() => {
    const a = was.current, el = ref.current; was.current = value;
    if (a === null || value === null || a === value || !el || Math.abs(value / a - 1) < 5e-4) return;
    el.classList.remove('flash-up', 'flash-down'); void el.offsetWidth; el.classList.add(value > a ? 'flash-up' : 'flash-down');
  }, [value]);
  return <span ref={ref} className="flash">{children}</span>;
}
