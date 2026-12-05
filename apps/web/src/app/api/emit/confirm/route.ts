import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { PublicKey } from '@solana/web3.js';
import { vaultPda } from '@planck/hohlraum-client';
import { fromHex, verifyPlanckProof, type PlanckProof } from '@planck/crypto';
import { db, schema } from '@/db';
import { COINS } from '@/lib/server/coins';
import { bad, handler, HttpError, rateLimit, readJson } from '@/lib/server/http';
import { fetchCidJson } from '@/lib/server/ipfs';
import { connection } from '@/lib/server/rpc';
import { confirmSchema, parse } from '@/lib/server/validate';
import { cidOf, publicConfig } from '@/lib/config';
import { findCreateV2, signersOf, tokenAfter } from '@/lib/shared/pump';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function getTx(signature: string) {
  for (let i = 0; i < 6; i++) {
    const tx = await connection().getTransaction(signature, { maxSupportedTransactionVersion: 1, commitment: 'confirmed' });
    if (tx) return tx;
    await new Promise((r) => setTimeout(r, 1500));
  }
  return null;
}

/** Nothing the browser says is stored. Every field comes from the transaction on chain or from IPFS. */
export const POST = handler(async (req) => {
  rateLimit(req, 'confirm', 20);
  const b = parse(confirmSchema, await readJson(req));
  const tx = await getTx(b.signature);
  if (!tx) throw new HttpError(404, 'The transaction is not visible yet. Try again shortly.');
  if (tx.meta?.err) bad('The transaction failed on chain.');
  const c = findCreateV2(tx)!;
  if (!c) bad('The transaction does not create a coin on pump.fun.');
  const signers = signersOf(tx);
  if (!signers.includes(c.creator) || !signers.includes(c.mint)) bad('The creator did not sign this transaction.');

  const cid = cidOf(c.uri);
  if (!cid) bad('The metadata address has no CID.');
  const meta = (await fetchCidJson(cid!)) as Record<string, any>;
  const proof = meta?.planck as PlanckProof;
  const input = { creator: new PublicKey(c.creator).toBytes(), mint: new PublicKey(c.mint).toBytes(), name: c.name, symbol: c.symbol, image: String(meta?.image ?? '') };
  if (!proof || meta.name !== c.name || meta.symbol !== c.symbol) bad('The metadata does not match the coin.');
  const v = verifyPlanckProof(proof, input);
  if (!v.ok) bad(`The proof does not hold: ${v.checks.find((x) => !x.ok)?.name}.`);

  let vault: string | null = null, sealed: bigint = 0n;
  if (b.vaultId && publicConfig.programId) {
    const pda = vaultPda(new PublicKey(publicConfig.programId), fromHex(b.vaultId))[0].toBase58();
    const sealTx = b.sealSignature ? await getTx(b.sealSignature) : tx;
    if (sealTx && !sealTx.meta?.err) sealed = tokenAfter(sealTx, c.mint, pda);
    if (sealed > 0n) vault = pda;
  }
  const str = (x: unknown, n: number) => (typeof x === 'string' ? x.slice(0, n) : '');
  const tw = str(meta.twitter, 200);
  const row = {
    mint: c.mint, name: c.name, symbol: c.symbol, description: str(meta.description, 1000), image: input.image, metadataUri: c.uri,
    creator: c.creator, planckAddress: proof.address, slhPk: proof.slhPk, digest: proof.digest,
    twitter: /^https:\/\/(x|twitter)\.com\//.test(tw) ? tw : null,
    signature: b.signature, slot: tx.slot, createdAt: new Date((tx.blockTime ?? Date.now() / 1000) * 1000),
    vaultPda: vault, sealedAmount: vault ? sealed.toString() : null,
  };
  const d = await db();
  // Confirming again may add the sealed state, never take it away. The platform index may have listed the coin first,
  // without its proof, so the proven fields are written again.
  const { mint: _, vaultPda: __, sealedAmount: ___, ...proven } = row;
  await d.insert(schema.coins).values(row).onConflictDoUpdate({
    target: schema.coins.mint, set: { ...proven, ...(vault ? { vaultPda: vault, sealedAmount: row.sealedAmount } : {}) },
  });
  revalidateTag(COINS);
  return NextResponse.json({ mint: c.mint, sealed: vault !== null });
});
