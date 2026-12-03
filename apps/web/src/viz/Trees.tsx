'use client';
import { hypertreePainter } from './paint/hypertree';
import { wotsPainter } from './paint/wots';
import { useLive, usePainter } from './react';

/** SLH-DSA signing, fraction 0..1. */
export function Hypertree({ fraction, seed }: { fraction: number; seed: string }) {
  const live = useLive({ fraction, seed });
  const ref = usePainter(() => hypertreePainter(() => live.current));
  return <canvas ref={ref} role="img" aria-label={`Signature hypertree, ${Math.round(fraction * 100)} percent climbed: fourteen FORS trees, then seven layers of height nine.`} />;
}

/** WOTS, chain = index of the chain being computed; -1 for none, 66 for all. */
export function WotsChains({ chain, seed, dark = true }: { chain: number; seed: string; dark?: boolean }) {
  const live = useLive({ chain, seed, dark });
  const ref = usePainter(() => wotsPainter(() => live.current));
  return <canvas ref={ref} role="img" aria-label={`Sixty-seven hash chains of fifteen steps; ${Math.max(0, chain + 1)} computed.`} />;
}
