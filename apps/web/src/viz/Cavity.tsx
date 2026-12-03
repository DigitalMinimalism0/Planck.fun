'use client';
import { useSyncExternalStore } from 'react';
import { cavityPainter } from './paint/cavity';
import { cavityTemperature } from './paint/spectrum';
import { useLive, usePainter } from './react';

/** The vault desk sits in another tree (a wallet island), so the balance travels through this small store. */
let sol = 0.6, sealed = true;
const subs = new Set<() => void>();
export function setCavity(balanceSol: number, isSealed: boolean) { if (sol === balanceSol && sealed === isSealed) return; sol = balanceSol; sealed = isSealed; subs.forEach((f) => f()); }
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export function Cavity() {
  const b = useSyncExternalStore(sub, () => sol, () => 0.6), s = useSyncExternalStore(sub, () => sealed, () => true);
  const live = useLive({ T: cavityTemperature(b), sealed: s });
  const ref = usePainter(() => cavityPainter(() => live.current), 1.75);
  return <canvas ref={ref} role="img" aria-label={`Cross-section of a cavity with photons inside, ${s ? 'sealed' : 'open'}.`} />;
}
