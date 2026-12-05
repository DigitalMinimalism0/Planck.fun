import { NextResponse } from 'next/server';
import { COMMIT_LEN, equal, fromHex, launchCommit, launchDigest, planckAddress, slhVerify, toHex, type EvmProof } from '@planck/crypto';
import { CHAINS } from '@/lib/chains';
import { publicConfig } from '@/lib/config';
import { commitUrl } from '@/lib/evm/pons';
import { padFactory } from '@/lib/evm/proof';
import { flapMetadata } from '@/lib/server/flap';
import { bad, handler, rateLimit, readJson } from '@/lib/server/http';
import { imageUri, pin, readUploaded } from '@/lib/server/ipfs';
import { parse, prepareEvmSchema } from '@/lib/server/validate';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Checks the signature and the salt, keeps the proof, and hands the texts to the launchpad. Holds no key and signs nothing. */
export const POST = handler(async (req) => {
  rateLimit(req, 'prepare', 10);
  const b = parse(prepareEvmSchema, await readJson(req));
  const image = imageUri(b.imageCid), pk = fromHex(b.slhPk), sig = fromHex(b.sig), salt = fromHex(b.salt);
  const digest = launchDigest({ chainId: CHAINS[b.chain].evm, factory: fromHex(padFactory(b.chain).slice(2)), creator: fromHex(b.creator.slice(2)), name: b.name, symbol: b.symbol, image });
  if (!slhVerify(sig, digest, pk)) bad('The SLH-DSA signature does not match.');
  if (!equal(salt.slice(0, COMMIT_LEN), launchCommit(pk, digest, sig))) bad('The salt does not carry the signature.');
  const website = commitUrl(publicConfig.siteUrl, b.salt.slice(0, COMMIT_LEN * 2));
  const planck: EvmProof = { v: 2, scheme: 'SLH-DSA-SHA2-128s', address: planckAddress(pk), slhPk: b.slhPk, digest: toHex(digest), sig: b.sig, salt: b.salt };
  const doc = { name: b.name, symbol: b.symbol, description: b.description, image, ...(b.twitter ? { twitter: b.twitter } : {}), website, chain: b.chain, launchpad: CHAINS[b.chain].pad, factory: padFactory(b.chain), creator: b.creator, planck };
  const proof = await pin(new TextEncoder().encode(JSON.stringify(doc)), 'proof.json', 'application/json');
  let meta = '';
  if (b.chain === 'bsc') {
    const file = await readUploaded(b.imageCid);
    if (!file) bad('The picture is not there any more. Pick it again.');
    meta = await flapMetadata(file!, { description: b.description, website, twitter: b.twitter || null, creator: b.creator });
  }
  return NextResponse.json({ proof, image, website, meta });
});
