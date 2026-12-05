'use client';
import { useCallback, useSyncExternalStore } from 'react';

/** Coins a visitor watches. Kept in this browser only: no wallet and no account is needed. */
const KEY = 'planck:stars', EVENT = 'planck:stars', NONE: string[] = [];
let cache: { raw: string | null; list: string[] } = { raw: null, list: NONE };
function read(): string[] {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { /* private mode */ }
  if (raw !== cache.raw) {
    let list = NONE;
    try { const v: unknown = raw ? JSON.parse(raw) : []; if (Array.isArray(v)) list = v.filter((x): x is string => typeof x === 'string').slice(0, 500); } catch { /* not ours */ }
    cache = { raw, list };
  }
  return cache.list;
}
function subscribe(f: () => void) {
  window.addEventListener('storage', f); window.addEventListener(EVENT, f);
  return () => { window.removeEventListener('storage', f); window.removeEventListener(EVENT, f); };
}

export function useStars() {
  const list = useSyncExternalStore(subscribe, read, () => NONE);
  const toggle = useCallback((mint: string) => {
    const now = read(), next = now.includes(mint) ? now.filter((m) => m !== mint) : [mint, ...now];
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return { list, has: (mint: string) => list.includes(mint), toggle };
}
