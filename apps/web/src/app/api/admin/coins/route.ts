import { NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { z } from 'zod';
import { bad, handler, HttpError, rateLimit, readJson } from '@/lib/server/http';
import { adminCoins, requireAdmin, setCoin } from '@/lib/server/admin';
import { COINS } from '@/lib/server/coins';

export const dynamic = 'force-dynamic';
const noStore = { headers: { 'cache-control': 'no-store' } };

/** Every coin, hidden ones too. */
export const GET = handler(async (req) => {
  rateLimit(req, 'admin', 120);
  requireAdmin(req);
  return NextResponse.json({ coins: await adminCoins(new URL(req.url).searchParams.get('q') ?? '') }, noStore);
});

const Change = z.object({ mint: z.string().min(32).max(44), hidden: z.boolean().optional(), platform: z.boolean().optional() });
/** Takes a coin off the board, puts it back, or marks it as a platform coin. */
export const POST = handler(async (req) => {
  rateLimit(req, 'admin', 120);
  const who = requireAdmin(req);
  const p = Change.safeParse(await readJson(req));
  if (!p.success) bad('Give a coin address and what to change.');
  const { mint, ...change } = p.data!;
  if (!(await setCoin(mint, change))) throw new HttpError(404, 'This coin is not on the board.');
  revalidateTag(COINS);
  console.log('[admin]', who, mint, JSON.stringify(change));
  return NextResponse.json({ ok: true }, noStore);
});
