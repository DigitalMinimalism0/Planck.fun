import 'server-only';
import { createHash } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { PublicKey, type ConfirmedSignatureInfo, type VersionedTransactionResponse } from '@solana/web3.js';
import { verifyPlanckProof, type PlanckProof } from '@planck/crypto';
import { db, schema } from '@/db';
import { cidOf, PLATFORM_WALLETS } from '../config';
import { findCreates, signersOf, type Created } from '../shared/pump';
import { fetchCidJson } from './ipfs';
import { connection, patient } from './rpc';
import { isDemo } from './demo';
import { HttpError } from './http';

const EVERY = 10_000, WAIT = 2_500, MAX_TX = 300, BATCH = 2, PAGE = 1000, MAX_BYTES = 200_000;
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
    const txs = await Promise.all(part.map((s) => (s.err ? null : patient(() => c.getTransaction(s.signature, { maxSupportedTransactionVersion: 1, commitment: 'confirmed' })))));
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
/** Lists new coins of the platform's wallets. At most every 10 seconds per instance, and a page never waits longer than 2.5. */
export async function syncPlatform(): Promise<void> {
  if (isDemo) return;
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

const META_PROGRAM = new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s');
const OLDEST_PAGES = 5;

/** Name, symbol and metadata link as the chain keeps them: Metaplex for older pump coins, the mint itself for Token-2022 ones. */
async function onChainMeta(mint: PublicKey): Promise<{ name: string; symbol: string; uri: string } | null> {
  const c = connection();
  const [pda] = PublicKey.findProgramAddressSync([Buffer.from('metadata'), META_PROGRAM.toBuffer(), mint.toBuffer()], META_PROGRAM);
  const info = await patient(() => c.getAccountInfo(pda, 'confirmed'));
  if (info && info.data.length > 69) {
    const d = info.data;
    let o = 65; // key, update authority, mint
    const str = () => { const n = d.readUInt32LE(o); o += 4; const s = d.subarray(o, o + n).toString('utf8').replace(/\0+$/, '').trim(); o += n; return s; };
    try { const name = str(), symbol = str(), uri = str(); return { name, symbol, uri }; } catch { /* fall through */ }
  }
  const { getTokenMetadata, TOKEN_2022_PROGRAM_ID } = await import('@solana/spl-token');
  const t = await getTokenMetadata(c, mint, 'confirmed', TOKEN_2022_PROGRAM_ID).catch(() => null);
  return t ? { name: t.name, symbol: t.symbol, uri: t.uri } : null;
}

/**
 * Lists a pump.fun coin as a platform coin, by its address. An admin action: anyone's coin can be listed this way.
 * The create transaction is looked up so that the coin carries its real launch time; a coin with a very long history
 * is listed from what the chain says about it now.
 */
export async function listPumpCoin(address: string): Promise<{ mint: string; name: string; symbol: string; added: boolean }> {
  const mint = new PublicKey(address), m = mint.toBase58(), c = connection(), d = await db();
  const have = (await d.select().from(schema.coins).where(eq(schema.coins.mint, m)).limit(1))[0];
  if (have) {
    await d.update(schema.coins).set({ platform: true, hidden: false }).where(eq(schema.coins.mint, m));
    return { mint: m, name: have.name, symbol: have.symbol, added: false };
  }
  const { PUMP_SDK, bondingCurvePda } = await import('@pump-fun/pump-sdk');
  const curveInfo = await patient(() => c.getAccountInfo(bondingCurvePda(m), 'confirmed'));
  if (!curveInfo) throw new HttpError(400, 'pump.fun has no coin at this address.');
  const curve = PUMP_SDK.decodeBondingCurve(curveInfo);

  // The oldest transaction of the mint is its creation. Only a bonus: it gives the real launch time, and free nodes often refuse it.
  let oldest: ConfirmedSignatureInfo | undefined, tx: VersionedTransactionResponse | null = null;
  try {
    for (let i = 0, before: string | undefined; i < OLDEST_PAGES; i++) {
      const page = await c.getSignaturesForAddress(mint, { limit: PAGE, before }, 'confirmed');
      if (page.length) oldest = page[page.length - 1];
      if (page.length < PAGE) break;
      if (i === OLDEST_PAGES - 1) oldest = undefined; // still not at the start
      before = page[page.length - 1].signature;
    }
    if (oldest && !oldest.err) tx = await c.getTransaction(oldest.signature, { maxSupportedTransactionVersion: 1, commitment: 'confirmed' });
  } catch (e) { oldest = undefined; console.warn('[admin list] no history:', e instanceof Error ? e.message.slice(0, 120) : e); }
  const made = tx ? findCreates(tx).find((x) => x.mint === m) : undefined;

  const base = made ?? await (async () => {
    const meta = await onChainMeta(mint);
    if (!meta) throw new HttpError(400, 'The name of this coin could not be read from the chain.');
    return { mint: m, ...meta, creator: curve.creator.toBase58() };
  })();
  const name = base.name.slice(0, 64), symbol = base.symbol.slice(0, 16);
  const slot = made && tx ? tx.slot : await c.getSlot('confirmed').catch(() => 0);
  const at = made && tx?.blockTime ? tx.blockTime * 1000 : oldest?.blockTime ? oldest.blockTime * 1000 : Date.now();
  await d.insert(schema.coins).values({
    mint: m, name, symbol, metadataUri: base.uri, creator: base.creator, ...(await details({ ...base, name, symbol })),
    signature: made && oldest ? oldest.signature : `admin:${m}`, slot, createdAt: new Date(at), platform: true,
  }).onConflictDoUpdate({ target: schema.coins.mint, set: { platform: true, hidden: false } });
  return { mint: m, name, symbol, added: true };
}
