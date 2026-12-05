import 'server-only';
import fs from 'node:fs';
import type { MarketState } from '../types';
import { isLocal } from './env';

/**
 * A made-up market, to look at the site without a chain. Only on a developer's machine: PLANCK_DEMO names the file
 * that e2e/local/seed.mts writes. With it the chains are not asked for coins, prices or trades.
 */
const file = isLocal ? process.env.PLANCK_DEMO : undefined;
export const isDemo = !!file;
export function demoMarkets(mints: string[]): Map<string, MarketState> {
  const all = JSON.parse(fs.readFileSync(file!, 'utf8')) as Record<string, MarketState>;
  return new Map(mints.flatMap((m) => (all[m] ? [[m, all[m]] as [string, MarketState]] : [])));
}
