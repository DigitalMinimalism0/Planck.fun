'use client';
import { wotsPainter } from './paint/wots';
import { useLive, usePainter } from './react';

/** WOTS, chain = index of the chain being computed; -1 for none, 66 for all. */
export function WotsChains({ chain, seed }: { chain: number; seed: string }) {
  const live = useLive({ chain, seed });
  const ref = usePainter(() => wotsPainter(() => live.current));
  return <canvas ref={ref} role="img" aria-label={`Sixty-seven hash chains of fifteen steps; ${Math.max(0, chain + 1)} computed.`} />;
}
