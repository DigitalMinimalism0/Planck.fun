import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { isEvmAddress, isEvmChain } from '@/lib/chains';
import { cidOf } from '@/lib/config';
import { handler, HttpError, rateLimit } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

/** Where to look: the launch transaction and the proof of a coin. A hint only. The browser checks both against the chain. */
export const GET = handler(async (req, ctx) => {
  rateLimit(req, 'proof', 60);
  const mint = String((await ctx.params).mint).toLowerCase();
  if (!isEvmAddress(mint)) throw new HttpError(400, 'Not an address.');
  const r = (await (await db()).select().from(schema.coins).where(eq(schema.coins.mint, mint)).limit(1))[0];
  if (!r || !isEvmChain(r.chain)) throw new HttpError(404, 'This coin was not launched here.');
  return NextResponse.json({ chain: r.chain, hash: r.signature, proof: cidOf(r.metadataUri) });
});
