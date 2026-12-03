import { NextResponse } from 'next/server';
import { getCoin } from '@/lib/server/coins';
import { handler, HttpError, rateLimit } from '@/lib/server/http';
import { solUsd, syncTrades, tradesOf } from '@/lib/server/market';

export const dynamic = 'force-dynamic';

/** Trades and chart points of a coin launched here. */
export const GET = handler(async (req, ctx) => {
  rateLimit(req, 'trades', 120);
  const c = await getCoin((await ctx.params).mint);
  if (!c) throw new HttpError(404, 'Not found.');
  await syncTrades(c.mint);
  const [t, usd] = await Promise.all([tradesOf(c.mint), solUsd()]);
  return NextResponse.json({ ...t, solUsd: usd }, { headers: { 'cache-control': 'no-store' } });
});
