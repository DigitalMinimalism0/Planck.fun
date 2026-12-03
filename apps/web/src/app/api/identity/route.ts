import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db, schema } from '@/db';
import { bad, handler, rateLimit } from '@/lib/server/http';
import { identitiesByAddress, identityOf } from '@/lib/server/identity';
import { isPubkey } from '@/lib/shared/pump';

export const dynamic = 'force-dynamic';

/** An index, not a source of truth: /measure checks whatever comes back against the chain. */
export const GET = handler(async (req) => {
  rateLimit(req, 'identity-get', 60);
  const q = new URL(req.url).searchParams;
  const wallet = q.get('wallet'), address = q.get('address');
  if (wallet) {
    if (!isPubkey(wallet)) bad('Not a Solana address.');
    const row = await identityOf(wallet);
    return NextResponse.json({ identity: row && { wallet: row.wallet, slhPk: row.slhPk, address: row.address, cid: row.cid, signature: row.signature } });
  }
  if (!address || !/^h1[1-9A-HJ-NP-Za-km-z]{20,32}$/.test(address)) bad('Not an h1 address.');
  const d = await db();
  const [ids, coins] = await Promise.all([
    identitiesByAddress(address!),
    d.select({ mint: schema.coins.mint, name: schema.coins.name, symbol: schema.coins.symbol }).from(schema.coins).where(eq(schema.coins.planckAddress, address!)).limit(50),
  ]);
  return NextResponse.json({ wallets: ids.map((i) => i.wallet), coins });
});
