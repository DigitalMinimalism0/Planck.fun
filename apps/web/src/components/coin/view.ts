import type { CoinSummary } from '@/lib/types';
import { age } from '@/components/ui/format';

/** A coin plus what the page needs to draw it. */
export interface CoinView extends CoinSummary { age: string }
export const toView = (c: CoinSummary): CoinView => ({ ...c, age: age(c.createdAt) });
