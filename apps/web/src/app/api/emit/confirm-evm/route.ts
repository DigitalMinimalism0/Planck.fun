import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import type { EvmProof } from '@planck/crypto';
import type { Hex } from 'viem';
import { db, schema } from '@/db';
import { COINS } from '@/lib/server/coins';
import { checkLaunch, readLaunch, type Launched } from '@/lib/evm/proof';
import { evm } from '@/lib/server/evm';
import { bad, handler, HttpError, rateLimit, readJson } from '@/lib/server/http';
import { fetchCidJson, metadataUri } from '@/lib/server/ipfs';
import { confirmEvmSchema, parse } from '@/lib/server/validate';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Nothing the browser says is stored. Every field comes from the chain, or from a proof that fits it. */
export const POST = handler(async (req) => {
  rateLimit(req, 'confirm', 20);
  const b = parse(confirmEvmSchema, await readJson(req)), c = evm(b.chain);
  let l: Launched | null = null;
  for (let i = 0; i < 8 && !l; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1500));
    try { l = await readLaunch(c, b.chain, b.hash as Hex); } catch (e) { bad(e instanceof Error ? e.message.split('\n')[0] : 'The transaction could not be read.'); }
  }
  if (!l) throw new HttpError(404, 'The transaction is not visible yet. Try again shortly.');
  const doc = (await fetchCidJson(b.proof)) as Record<string, any>, proof = doc?.planck as EvmProof, image = String(doc?.image ?? '');
  const v = checkLaunch(b.chain, l, proof, image);
  if (!v.ok) bad(`The proof does not hold: ${v.checks.find((x) => !x.ok)?.name}.`);
  const block = await c.getBlock({ blockNumber: BigInt(l.block) });
  const str = (x: unknown, n: number) => (typeof x === 'string' ? x.slice(0, n) : ''), tw = str(doc.twitter, 200);
  const row = {
    mint: l.token, chain: b.chain, salt: proof.salt, name: l.name, symbol: l.symbol, description: str(doc.description, 1000), image, metadataUri: metadataUri(b.proof),
    creator: l.creator, planckAddress: proof.address, slhPk: proof.slhPk, digest: proof.digest, twitter: /^https:\/\/(x|twitter)\.com\//.test(tw) ? tw : null,
    signature: b.hash, slot: l.block, createdAt: new Date(Number(block.timestamp) * 1000), vaultPda: null, sealedAmount: null,
  };
  const { mint: _, ...rest } = row;
  await (await db()).insert(schema.coins).values(row).onConflictDoUpdate({ target: schema.coins.mint, set: rest });
  revalidateTag(COINS);
  return NextResponse.json({ mint: l.token });
});
