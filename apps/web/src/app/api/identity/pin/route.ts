import { NextResponse } from 'next/server';
import { PublicKey } from '@solana/web3.js';
import { verifyRegistration } from '@planck/crypto';
import { bad, handler, rateLimit, readJson } from '@/lib/server/http';
import { pin } from '@/lib/server/ipfs';
import { parse, pinIdentitySchema } from '@/lib/server/validate';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export const POST = handler(async (req) => {
  rateLimit(req, 'identity', 10);
  const d = parse(pinIdentitySchema, await readJson(req));
  if (!verifyRegistration(d, new PublicKey(d.wallet).toBytes())) bad('The registration signature does not match.');
  const doc = { v: 1, wallet: d.wallet, slhPk: d.slhPk, statementHex: d.statementHex, sig: d.sig };
  return NextResponse.json({ cid: await pin(new TextEncoder().encode(JSON.stringify(doc)), 'registration.json', 'application/json') });
});
