import { NextResponse } from 'next/server';
import { PublicKey } from '@solana/web3.js';
import { emitDigest, fromHex, planckAddress, slhVerify, toHex, type PlanckProof } from '@planck/crypto';
import { bad, handler, rateLimit, readJson } from '@/lib/server/http';
import { imageUri, metadataUri, pin } from '@/lib/server/ipfs';
import { parse, prepareSchema } from '@/lib/server/validate';
import { platformFee } from '@/lib/server/env';
import { publicConfig } from '@/lib/config';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Checks the SLH-DSA signature and pins the metadata. Holds no key and signs nothing. */
export const POST = handler(async (req) => {
  rateLimit(req, 'prepare', 10);
  const b = parse(prepareSchema, await readJson(req));
  const image = imageUri(b.imageCid);
  const digest = emitDigest({ creator: new PublicKey(b.creator).toBytes(), mint: new PublicKey(b.mint).toBytes(), name: b.name, symbol: b.symbol, image });
  const pk = fromHex(b.slhPk);
  if (!slhVerify(fromHex(b.sig), digest, pk)) bad('The SLH-DSA signature does not match.');
  const proof: PlanckProof = {
    v: 1, scheme: 'SLH-DSA-SHA2-128s', address: planckAddress(pk), slhPk: b.slhPk,
    registration: b.registration, digest: toHex(digest), sig: b.sig,
  };
  const metadata = {
    name: b.name, symbol: b.symbol, description: b.description, image,
    ...(b.twitter ? { twitter: b.twitter } : {}),
    website: `${publicConfig.siteUrl}/coin/${b.mint}`,
    planck: proof,
  };
  const cid = await pin(new TextEncoder().encode(JSON.stringify(metadata)), 'metadata.json', 'application/json');
  const fee = platformFee();
  return NextResponse.json({ metadataUri: metadataUri(cid), platformFeeLamports: fee.lamports, treasury: fee.treasury });
});
