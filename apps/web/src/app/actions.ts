'use server';
import { listCoins } from '@/lib/server/coins';
import type { CoinSort } from '@/lib/types';
import { toView, type CoinView } from '@/components/coin/view';

const SORTS: CoinSort[] = ['trending', 'newest', 'marketcap', 'graduating', 'graduated'];

/** Sort and search for the board. The first page of results is already in the HTML. */
export async function queryCoins(sort: string, q: string): Promise<CoinView[]> {
  const s = SORTS.includes(sort as CoinSort) ? (sort as CoinSort) : 'newest';
  return (await listCoins({ sort: s, q: String(q ?? '').slice(0, 80), limit: 60 })).map(toView);
}
