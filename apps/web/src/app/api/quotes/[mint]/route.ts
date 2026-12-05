import { NextResponse } from 'next/server';
import { bad, handler, HttpError, rateLimit } from '@/lib/server/http';
import { checkQuote } from '@/lib/server/quotes';
import { isPubkey } from '@/lib/shared/pump';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/** A pasted address: is it a token that pump.fun accepts as a pair? */
export const GET = handler(async (req, ctx) => {
  rateLimit(req, 'quote', 30);
  const { mint } = await ctx.params;
  if (!isPubkey(mint)) bad('Not a Solana address.');
  const pair = await checkQuote(mint);
  if (!pair) throw new HttpError(404, 'pump.fun does not accept this token as a pair.');
  return NextResponse.json({ pair }, { headers: { 'cache-control': 'public, max-age=60' } });
});
