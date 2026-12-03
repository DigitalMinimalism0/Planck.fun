'use client';
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

const useIso = typeof window === 'undefined' ? useEffect : useLayoutEffect;
const MARK = '[aria-current], [aria-pressed="true"], [aria-selected="true"]';

/** One marker that travels between the choices of a group. The container gets --sx and --sw, and data-slide when measured. */
export function useSlide<T extends HTMLElement>(): RefObject<T | null> {
  const ref = useRef<T>(null);
  const put = () => {
    const el = ref.current; if (!el) return;
    const on = el.querySelector<HTMLElement>(MARK);
    if (!on || !on.offsetWidth) { el.style.setProperty('--sw', '0'); return; }
    el.style.setProperty('--sx', `${on.offsetLeft}px`); el.style.setProperty('--sw', String(on.offsetWidth));
    if (!el.dataset.slide) requestAnimationFrame(() => requestAnimationFrame(() => { el.dataset.slide = '1'; }));
  };
  useIso(put);
  useEffect(() => {
    const el = ref.current; if (!el) return; let on = true;
    const ro = new ResizeObserver(put); ro.observe(el); [...el.children].forEach((c) => ro.observe(c));
    void document.fonts.ready.then(() => on && put());
    return () => { on = false; ro.disconnect(); };
  }, []);
  return ref;
}
