'use server';
import { coinsBy, getPulse, listCoins } from '@/lib/server/coins';
import { isChain } from '@/lib/chains';
import type { CoinSort, Pulse } from '@/lib/types';
import { toView, type CoinView } from '@/components/coin/view';

const SORTS: CoinSort[] = ['trending', 'newest', 'marketcap', 'graduating', 'graduated'];

/** Sort and search for the board. The first page of results is already in the HTML. */
export async function queryCoins(sort: string, q: string, chain?: string): Promise<CoinView[]> {
  const s = SORTS.includes(sort as CoinSort) ? (sort as CoinSort) : 'newest';
  return (await listCoins({ sort: s, q: String(q ?? '').slice(0, 80), limit: 60, chain: isChain(chain) ? chain : undefined })).map(toView);
}

/** Every coin of one creator, for the My coins page. */
export async function coinsOf(creator: string): Promise<CoinView[]> {
  return (await coinsBy(String(creator ?? '').slice(0, 44))).map(toView);
}

/** Totals and the newest trades, for the strip above the board. */
export async function queryPulse(): Promise<Pulse> {
  return getPulse();
}

/** The coins a visitor watches, by address. */
export async function coinsWatched(mints: string[]): Promise<CoinView[]> {
  const want = new Set((Array.isArray(mints) ? mints : []).filter((m) => typeof m === 'string' && m.length <= 44).slice(0, 100));
  return want.size ? (await listCoins({ limit: 500 })).filter((c) => want.has(c.mint)).map(toView) : [];
}
