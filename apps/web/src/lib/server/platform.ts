import 'server-only';
import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { PublicKey, type ConfirmedSignatureInfo, type VersionedTransactionResponse } from '@solana/web3.js';
import { verifyPlanckProof, type PlanckProof } from '@planck/crypto';
import { db, schema } from '@/db';
import { cidOf, PLATFORM_WALLETS } from '../config';
import { findCreates, signersOf, type Created } from '../shared/pump';
import { fetchCidJson } from './ipfs';
import { connection } from './rpc';

const EVERY = 10_000, WAIT = 8_000, MAX_TX = 300, BATCH = 2, PAGE = 1000, MAX_BYTES = 200_000;
const text = (x: unknown, n: number) => (typeof x === 'string' ? x.slice(0, n) : '');

/** Coins of this transaction that the wallet created and signed for. Anyone can name a wallet as creator, so the signature is required. */
export const createdBy = (tx: VersionedTransactionResponse, wallet: string): Created[] =>
  tx.meta?.err || !signersOf(tx).includes(wallet) ? [] : findCreates(tx).filter((c) => c.creator === wallet);

async function readMeta(uri: string): Promise<Record<string, unknown>> {
  const cid = cidOf(uri);
  if (cid) return ((await fetchCidJson(cid)) ?? {}) as Record<string, unknown>;
  if (!/^https:\/\//.test(uri)) return {};
  const r = await fetch(uri, { signal: AbortSignal.timeout(6000), cache: 'no-store' });
  if (!r.ok || Number(r.headers.get('content-length') ?? 0) > MAX_BYTES) throw new Error(`metadata answered ${r.status}`);
  const t = await r.text();
  if (t.length > MAX_BYTES) throw new Error('metadata is too large');
  return (JSON.parse(t) ?? {}) as Record<string, unknown>;
}

/** What the metadata adds. The proof is kept only if it really holds; otherwise the coin is listed without one. */
async function details(c: Created) {
  const meta = await readMeta(c.uri).catch((): Record<string, unknown> => ({}));
  const image = text(meta.image, 500), tw = text(meta.twitter, 200);
  const base = {
    description: text(meta.description, 1000), image, twitter: /^https:\/\/(x|twitter)\.com\//.test(tw) ? tw : null,
    planckAddress: '', slhPk: '', digest: createHash('sha256').update(c.mint).digest('hex'), // only seeds a drawing
  };
  const proof = meta.planck as PlanckProof | undefined;
  try {
    if (proof && verifyPlanckProof(proof, { creator: new PublicKey(c.creator).toBytes(), mint: new PublicKey(c.mint).toBytes(), name: c.name, symbol: c.symbol, image }).ok) {
      return { ...base, planckAddress: proof.address, slhPk: proof.slhPk, digest: proof.digest };
    }
  } catch { /* not a usable proof */ }
  return base;
}

/** Small RPC plans answer 429 quickly, and the shared connection does not retry. */
async function patient<T>(call: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await call(); } catch (e) {
      if (i >= 4 || !/429|Too many requests/i.test(String(e))) throw e;
      await new Promise((r) => setTimeout(r, 400 * 2 ** i + Math.random() * 300));
    }
  }
}

async function syncWallet(wallet: string) {
  const d = await db(), c = connection(), key = new PublicKey(wallet);
  // Metadata that could not be read before gets another try.
  for (const r of await d.select().from(schema.coins).where(and(eq(schema.coins.creator, wallet), eq(schema.coins.image, ''))).limit(5)) {
    const x = await details({ mint: r.mint, name: r.name, symbol: r.symbol, uri: r.metadataUri, creator: wallet });
    if (x.image) await d.update(schema.coins).set(x).where(and(eq(schema.coins.mint, r.mint), eq(schema.coins.image, '')));
  }

  const until = (await d.select().from(schema.cursors).where(eq(schema.cursors.wallet, wallet)).limit(1))[0]?.signature;
  const sigs: ConfirmedSignatureInfo[] = [];
  for (let before: string | undefined; ;) {
    const page = await patient(() => c.getSignaturesForAddress(key, { limit: PAGE, until, before }, 'confirmed'));
    sigs.push(...page);
    if (page.length < PAGE) break;
    before = page[page.length - 1].signature;
  }
  sigs.reverse(); // oldest first, so the cursor never passes a transaction that was not handled
  for (let k = 0; k < Math.min(sigs.length, MAX_TX); k += BATCH) {
    const part = sigs.slice(k, Math.min(k + BATCH, MAX_TX));
    const txs = await Promise.all(part.map((s) => (s.err ? null : patient(() => c.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' })))));
    for (let i = 0; i < part.length; i++) {
      const s = part[i], tx = txs[i];
      if (!s.err && !tx) return; // not visible yet: start here next time
      if (tx) for (const coin of createdBy(tx, wallet)) {
        await d.insert(schema.coins).values({
          mint: coin.mint, name: coin.name, symbol: coin.symbol, metadataUri: coin.uri, creator: wallet, ...(await details(coin)),
          signature: s.signature, slot: tx.slot, createdAt: new Date((tx.blockTime ?? Date.now() / 1000) * 1000),
        }).onConflictDoNothing();
      }
      const at = { signature: s.signature, slot: s.slot };
      if (tx && createdBy(tx, wallet).length || i === part.length - 1) {
        await d.insert(schema.cursors).values({ wallet, ...at }).onConflictDoUpdate({ target: schema.cursors.wallet, set: at });
      }
    }
  }
}

let last: { at: number; done: boolean; p: Promise<void> } | undefined;
/** Lists new coins of the platform's wallets. At most every 10 seconds per instance, and a page never waits longer than 8. */
export async function syncPlatform(): Promise<void> {
  if (!last || (last.done && Date.now() - last.at >= EVERY)) {
    const run = { at: Date.now(), done: false, p: Promise.resolve() };
    run.p = (async () => { for (const w of PLATFORM_WALLETS) await syncWallet(w); })()
      .catch((e) => console.error('[platform]', e instanceof Error ? e.message : e)).finally(() => { run.done = true; });
    last = run;
  }
  let t: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([last.p, new Promise<void>((r) => { t = setTimeout(r, WAIT); })]);
  clearTimeout(t);
}
