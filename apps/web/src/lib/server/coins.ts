import 'server-only';
import { unstable_cache } from 'next/cache';
import { count, desc, eq, gte, isNotNull } from 'drizzle-orm';
import { PublicKey } from '@solana/web3.js';
import { db, schema } from '@/db';
import { ipfsUrl, isPlatformWallet } from '../config';
import type { CoinSort, CoinSummary, MarketState, SiteStats } from '../types';
import { lastDay, recordTicks, solUsd, type Day } from './market';
import { syncPlatform } from './platform';
import { connection } from './rpc';

type Row = typeof schema.coins.$inferSelect;

async function marketOf(mints: string[]): Promise<Map<string, MarketState>> {
  const out = new Map<string, MarketState>();
  if (!mints.length) return out;
  const { PUMP_SDK, bondingCurvePda, bondingCurveMarketCap, isBondingCurveMigrated, GLOBAL_PDA } = await import('@pump-fun/pump-sdk');
  const keys = [GLOBAL_PDA, ...mints.map((m) => bondingCurvePda(m))];
  const infos = (await Promise.all(
    Array.from({ length: Math.ceil(keys.length / 100) }, (_, i) => connection().getMultipleAccountsInfo(keys.slice(i * 100, i * 100 + 100))),
  )).flat();
  if (!infos[0]) return out;
  const initial = Number(PUMP_SDK.decodeGlobal(infos[0]).initialRealTokenReserves.toString());
  mints.forEach((m, i) => {
    const info = infos[i + 1];
    if (!info) return;
    try {
      const c = PUMP_SDK.decodeBondingCurve(info);
      const graduated = c.complete || isBondingCurveMigrated(c);
      if (c.virtualTokenReserves.isZero()) { out.set(m, { marketCapSol: 0, marketCapUsd: null, priceSol: 0, progress: 1, graduated: true }); return; }
      const cap = Number(bondingCurveMarketCap({ mintSupply: c.tokenTotalSupply, virtualQuoteReserves: c.virtualQuoteReserves, virtualTokenReserves: c.virtualTokenReserves }).toString()) / 1e9;
      const price = Number(c.virtualQuoteReserves.toString()) / Number(c.virtualTokenReserves.toString()) / 1e3;
      const progress = graduated ? 1 : Math.min(1, Math.max(0, 1 - Number(c.realTokenReserves.toString()) / initial));
      out.set(m, { marketCapSol: cap, marketCapUsd: null, priceSol: price, progress, graduated });
    } catch { /* unreadable curve: the card shows no market data */ }
  });
  return out;
}

/** Other launch tools host images on plain https. Those are only shown for the platform's own coins. */
const imageOf = (r: Row) => ipfsUrl(r.image) || (isPlatformWallet(r.creator) && /^https:\/\//.test(r.image) ? r.image : '');

const summary = (r: Row, market: MarketState | null, day?: Day): CoinSummary => ({
  mint: r.mint, name: r.name, symbol: r.symbol, description: r.description, imageUrl: imageOf(r), metadataUri: r.metadataUri,
  creator: r.creator, platform: isPlatformWallet(r.creator), planckAddress: r.planckAddress, digest: r.digest, signature: r.signature, createdAt: new Date(r.createdAt).toISOString(),
  twitter: r.twitter, sealed: r.vaultPda !== null, sealedAmount: r.sealedAmount, vaultPda: r.vaultPda, market,
  spark: day?.spark ?? [], change24h: day?.change ?? null, volume24hSol: day?.volumeSol ?? 0,
});

// Newest 500 coins with market data, shared by every visitor for 15 seconds.
const allCoins = unstable_cache(async (): Promise<CoinSummary[]> => {
  await syncPlatform();
  const rows = await (await db()).select().from(schema.coins).orderBy(desc(schema.coins.createdAt)).limit(500);
  const m = await marketOf(rows.map((r) => r.mint)).catch(() => new Map<string, MarketState>());
  await recordTicks(new Map([...m].map(([k, v]) => [k, v.marketCapSol]))).catch((e) => console.error('[ticks]', e instanceof Error ? e.message : e));
  const [day, usd] = await Promise.all([lastDay().catch(() => new Map<string, Day>()), solUsd()]);
  return rows.map((r) => summary(r, withUsd(m.get(r.mint) ?? null, usd), day.get(r.mint)));
}, ['coins-v3'], { revalidate: 15 });

export async function listCoins({ sort = 'newest', q = '', limit = 60 }: { sort?: CoinSort; q?: string; limit?: number } = {}): Promise<CoinSummary[]> {
  let list: CoinSummary[];
  try { list = await allCoins(); } catch (e) { console.error('[coins]', e instanceof Error ? e.message : e); return []; }
  const needle = q.trim().toLowerCase();
  if (needle) list = list.filter((c) => [c.name, c.symbol, c.mint, c.planckAddress].some((s) => s.toLowerCase().includes(needle)));
  if (sort === 'marketcap') list = [...list].sort((a, b) => (b.market?.marketCapSol ?? -1) - (a.market?.marketCapSol ?? -1));
  if (sort === 'graduating') list = [...list].sort((a, b) => key(b) - key(a));
  if (sort === 'trending') list = [...list].sort((a, b) => heat(b) - heat(a));
  if (sort === 'graduating') list = list.filter((c) => c.market && !c.market.graduated);
  if (sort === 'graduated') list = list.filter((c) => c.market?.graduated);
  return list.slice(0, limit);
}
const withUsd = (m: MarketState | null, usd: number | null): MarketState | null => m && { ...m, marketCapUsd: usd && m.marketCapSol > 0 ? m.marketCapSol * usd : null };
/** Recent volume and movement first, then size. Simple on purpose, and nobody can pay for a place. */
const heat = (c: CoinSummary) => c.volume24hSol * 10 + Math.abs(c.change24h ?? 0) * 20 + (c.market?.marketCapSol ?? 0) / 10;
const key = (c: CoinSummary) => (c.market ? (c.market.graduated ? -0.5 : c.market.progress) : -1);

export async function getCoin(mint: string): Promise<CoinSummary | null> {
  try {
    const m = new PublicKey(mint).toBase58();
    return await unstable_cache(async () => {
      const find = async () => (await (await db()).select().from(schema.coins).where(eq(schema.coins.mint, m)).limit(1))[0];
      let r = await find();
      if (!r) { await syncPlatform(); r = await find(); } // a new platform coin may not be listed yet
      if (!r) return null;
      const [market, day, usd] = await Promise.all([marketOf([m]).catch(() => new Map<string, MarketState>()), lastDay().catch(() => new Map<string, Day>()), solUsd()]);
      return summary(r, withUsd(market.get(m) ?? null, usd), day.get(m));
    }, ['coin-v3', m], { revalidate: 15 })();
  } catch { return null; }
}

export const getStats = async (): Promise<SiteStats> => {
  try { return await stats(); } catch { return { emitted24h: 0, emittedTotal: 0, sealedTotal: 0 }; }
};
const stats = unstable_cache(async (): Promise<SiteStats> => {
  const d = await db();
  const since = new Date(Date.now() - 86_400_000);
  const [a, b, c] = await Promise.all([
    d.select({ n: count() }).from(schema.coins).where(gte(schema.coins.createdAt, since)),
    d.select({ n: count() }).from(schema.coins),
    d.select({ n: count() }).from(schema.coins).where(isNotNull(schema.coins.vaultPda)),
  ]);
  return { emitted24h: a[0].n, emittedTotal: b[0].n, sealedTotal: c[0].n };
}, ['stats-v1'], { revalidate: 15 });
