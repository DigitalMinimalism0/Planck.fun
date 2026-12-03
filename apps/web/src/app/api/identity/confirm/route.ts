import { NextResponse } from 'next/server';
import { handler, HttpError, rateLimit, readJson } from '@/lib/server/http';
import { indexIdentity } from '@/lib/server/identity';
import { confirmIdentitySchema, parse } from '@/lib/server/validate';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export const POST = handler(async (req) => {
  rateLimit(req, 'identity-confirm', 10);
  const { wallet } = parse(confirmIdentitySchema, await readJson(req));
  const row = await indexIdentity(wallet);
  if (!row) throw new HttpError(404, 'No registration memo was found on chain for this wallet yet.');
  return NextResponse.json({ slhPk: row.slhPk, address: row.address, cid: row.cid, signature: row.signature });
});
