import { NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { bad, handler, HttpError, rateLimit, readJson } from '@/lib/server/http';
import { requireAdmin } from '@/lib/server/admin';
import { COINS } from '@/lib/server/coins';
import { listPumpCoin } from '@/lib/server/platform';
import { isPubkey } from '@/lib/shared/pump';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Lists a pump.fun coin as a platform coin, by its contract address. */
export const POST = handler(async (req) => {
  rateLimit(req, 'admin-list', 20);
  const who = requireAdmin(req);
  const { mint } = ((await readJson(req)) ?? {}) as { mint?: unknown };
  const m = typeof mint === 'string' ? mint.trim() : '';
  if (!isPubkey(m)) bad('That is not a Solana token address.');
  const r = await listPumpCoin(m).catch((e) => {
    if (e instanceof HttpError) throw e;
    console.error('[admin list]', e instanceof Error ? e.message.slice(0, 200) : e);
    throw new HttpError(502, 'The Solana node did not answer. Try again in a minute.');
  });
  revalidateTag(COINS);
  console.log('[admin] listed', who, r.mint);
  return NextResponse.json(r, { headers: { 'cache-control': 'no-store' } });
});
