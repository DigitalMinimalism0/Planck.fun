import { after, NextResponse } from 'next/server';
import { getCoin } from '@/lib/server/coins';
import { handler, HttpError, rateLimit } from '@/lib/server/http';
import { syncTrades, tradesOf } from '@/lib/server/market';
import { nativeUsd } from '@/lib/server/prices';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Trades and chart points of a coin launched here. */
export const GET = handler(async (req, ctx) => {
  rateLimit(req, 'trades', 120);
  const c = await getCoin((await ctx.params).mint);
  if (!c) throw new HttpError(404, 'Not found.');
  const work = syncTrades(c.mint, c.chain);
  after(() => work); // a long first read goes on after the answer
  await Promise.race([work, new Promise((r) => setTimeout(r, 6000))]);
  const [t, usd] = await Promise.all([tradesOf(c.mint), nativeUsd(c.chain)]);
  return NextResponse.json({ ...t, usd }, { headers: { 'cache-control': 'no-store' } });
});
