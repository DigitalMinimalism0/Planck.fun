import { NextResponse } from 'next/server';
import { handler, rateLimit } from '@/lib/server/http';
import { listQuotes } from '@/lib/server/quotes';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/** Everything a coin can be paired with. */
export const GET = handler(async (req) => {
  rateLimit(req, 'quotes', 60);
  return NextResponse.json({ pairs: await listQuotes() }, { headers: { 'cache-control': 'public, max-age=60, stale-while-revalidate=600' } });
});
