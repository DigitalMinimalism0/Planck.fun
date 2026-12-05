'use client';
import { useEffect, useState } from 'react';
import type { QuotePair } from '../types';
import { WSOL } from '../shared/pump';
import { get } from './api';

export const SOL_PAIR: QuotePair = { mint: WSOL, symbol: 'SOL', name: 'Solana', image: '/chains/solana.svg', decimals: 9, kind: 'sol', priceUsd: null };
let cache: Promise<QuotePair[]> | undefined;
export const loadPairs = () => (cache ??= get<{ pairs: QuotePair[] }>('/api/quotes').then((r) => r.pairs).catch((e) => { cache = undefined; throw e; }));
/** A pasted address. Fails when pump.fun does not accept it as a pair. */
export const findPair = (mint: string) => get<{ pair: QuotePair }>(`/api/quotes/${mint}`).then((r) => r.pair);

export function usePairs() {
  const [pairs, set] = useState<QuotePair[] | null>(null), [failed, fail] = useState(false);
  useEffect(() => { let on = true; loadPairs().then((p) => on && set(p)).catch(() => on && fail(true)); return () => { on = false; }; }, []);
  return { pairs: pairs ?? [SOL_PAIR], loading: !pairs && !failed, failed };
}
