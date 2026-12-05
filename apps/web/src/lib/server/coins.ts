import 'server-only';
import { unstable_cache } from 'next/cache';
import { and, count, desc, eq, gte, isNotNull, ne } from 'drizzle-orm';
import { PublicKey } from '@solana/web3.js';
import { db, schema } from '@/db';
import { isChain, isEvmAddress, type ChainId } from '../chains';
import { ipfsUrl, isPlatformWallet } from '../config';
import type { CoinSort, CoinSummary, MarketState, Pair, Pulse, SiteStats } from '../types';
import { demoMarkets, isDemo } from './demo';
import { evmMarkets } from './evm-market';
import { lastDay, recordTicks, type Day } from './market';
import { syncPlatform } from './platform';
import { allUsd } from './prices';
import { quoteOf, solPrices } from './quotes';
import { connection } from './rpc';
import { WSOL } from '../shared/pump';

type Row = typeof schema.coins.$inferSelect;

/** Market data of coins on any chain. A chain that does not answer keeps its last known prices. */
async function marketOf(rows: { mint: string; chain: string }[]): Promise<Map<string, MarketState>> {
  if (isDemo) return demoMarkets(rows.map((r) => r.mint));
  const out = new Map<string, MarketState>();
  const of = (c: ChainId) => rows.filter((r) => r.chain === c).map((r) => r.mint);
  await Promise.all((['solana', 'bsc', 'robinhood'] as const).map(async (chain) => {
    const mints = of(chain);
    try {
      const m = chain === 'solana' ? await pumpMarkets(mints) : await evmMarkets(chain, mints);
      for (const [k, v] of m) { out.set(k, v); lastMarket.set(k, v); }
    } catch (e) {
      console.error(`[market ${chain}]`, e instanceof Error ? e.message.split('\n')[0] : e);
      for (const k of mints) { const v = lastMarket.get(k); if (v) out.set(k, v); }
    }
  }));
  return out;
}

async function pumpMarkets(mints: string[]): Promise<Map<string, MarketState>> {
  const out = new Map<string, MarketState>();
  if (!mints.length) return out;
  const { PUMP_SDK, bondingCurvePda, bondingCurveMarketCap, isBondingCurveMigrated, GLOBAL_PDA } = await import('@pump-fun/pump-sdk');
  const keys = [GLOBAL_PDA, ...mints.map((m) => bondingCurvePda(m))];
  const infos = (await Promise.all(
    Array.from({ length: Math.ceil(keys.length / 100) }, (_, i) => connection().getMultipleAccountsInfo(keys.slice(i * 100, i * 100 + 100))),
  )).flat();
  if (!infos[0]) return out;
  const initial = Number(PUMP_SDK.decodeGlobal(infos[0]).initialRealTokenReserves.toString());
  const curves = mints.flatMap((mint, i) => {
    const info = infos[i + 1];
    try { return info ? [{ mint, c: PUMP_SDK.decodeBondingCurve(info) }] : []; } catch { return []; } // unreadable curve: the card shows no market data
  }).map((x) => ({ ...x, quote: !x.c.quoteMint || x.c.quoteMint.equals(PublicKey.default) ? WSOL : x.c.quoteMint.toBase58() }));
  // A coin paired with another token is measured in that token. Everything on this site is shown in the native coin or dollars.
  const others = [...new Set(curves.map((x) => x.quote))].filter((q) => q !== WSOL);
  const rate = new Map<string, number>([[WSOL, 1e-9]]);
  if (others.length) {
    const [p, qs] = await Promise.all([solPrices(others), Promise.all(others.map((q) => quoteOf(q).catch(() => null)))]);
    others.forEach((q, i) => { const sol = p.get(q), d = qs[i]?.decimals; if (sol && d !== undefined) rate.set(q, sol / 10 ** d); });
  }
  // After graduation the curve is empty. The price then comes from the open market.
  const done = (c: (typeof curves)[number]['c']) => c.complete || isBondingCurveMigrated(c);
  const open = await solPrices(curves.filter((x) => done(x.c)).map((x) => x.mint)).catch(() => new Map<string, number>());
  for (const { mint: m, c, quote } of curves) {
    const graduated = done(c), r = rate.get(quote) ?? 0, p = graduated ? open.get(m) : undefined;
    if (p) { out.set(m, { marketCap: p * (Number(c.tokenTotalSupply.toString()) / 1e6), marketCapUsd: null, price: p, quoteMint: quote, progress: 1, graduated: true }); continue; }
    if (c.virtualTokenReserves.isZero()) { out.set(m, { marketCap: 0, marketCapUsd: null, price: 0, quoteMint: quote, progress: 1, graduated: true }); continue; }
    const cap = Number(bondingCurveMarketCap({ mintSupply: c.tokenTotalSupply, virtualQuoteReserves: c.virtualQuoteReserves, virtualTokenReserves: c.virtualTokenReserves }).toString()) * r;
    const price = (Number(c.virtualQuoteReserves.toString()) * r) / (Number(c.virtualTokenReserves.toString()) / 1e6);
    const progress = graduated ? 1 : Math.min(1, Math.max(0, 1 - Number(c.realTokenReserves.toString()) / initial));
    out.set(m, { marketCap: cap, marketCapUsd: null, price: price, quoteMint: quote, progress, graduated });
  }
  return out;
}

async function pairsOf(list: MarketState[]): Promise<Map<string, Pair>> {
  const out = new Map<string, Pair>();
  await Promise.all([...new Set(list.map((m) => m.quoteMint))].filter((q) => q !== WSOL && !isEvmAddress(q)).map(async (q) => {
    const p = await quoteOf(q).catch(() => null);
    out.set(q, p ? { mint: q, symbol: p.symbol, name: p.name, image: p.image } : { mint: q, symbol: `${q.slice(0, 4)}…`, name: 'Token', image: '' });
  }));
  return out;
}

/** Other launch tools host images on plain https. Those are only shown for the platform's own coins. */
const isPlatform = (r: Row) => r.platform || isPlatformWallet(r.creator);
const imageOf = (r: Row) => ipfsUrl(r.image) || (isPlatform(r) && /^https:\/\//.test(r.image) ? r.image : '');

const summary = (r: Row, market: MarketState | null, day?: Day, pair: Pair | null = null): CoinSummary => ({
  chain: isChain(r.chain) ? r.chain : 'solana', mint: r.mint, name: r.name, symbol: r.symbol, description: r.description, imageUrl: imageOf(r), metadataUri: r.metadataUri,
  creator: r.creator, platform: isPlatform(r), planckAddress: r.planckAddress, digest: r.digest, signature: r.signature, createdAt: new Date(r.createdAt).toISOString(),
  twitter: r.twitter, sealed: r.vaultPda !== null, sealedAmount: r.sealedAmount, vaultPda: r.vaultPda, market, pair,
  spark: day?.spark ?? [], change24h: day?.change ?? null, volume24h: day?.volume ?? 0,
});

/** The last price that was read of each coin. Better an old price than none when the chain does not answer. */
const lastMarket = new Map<string, MarketState>();

/** Cache tag of the list. A confirmed launch refreshes it. */
export const COINS = 'coins';
// Newest 500 coins with market data, shared by every visitor for 15 seconds.
const allCoins = unstable_cache(async (): Promise<CoinSummary[]> => {
  await syncPlatform();
  return withMarket(await (await db()).select().from(schema.coins).where(eq(schema.coins.hidden, false)).orderBy(desc(schema.coins.createdAt)).limit(500));
}, ['coins-v6'], { revalidate: 15, tags: [COINS] });

async function withMarket(rows: Row[]): Promise<CoinSummary[]> {
  const m = await marketOf(rows);
  await recordTicks(new Map([...m].map(([k, v]) => [k, v.marketCap]))).catch((e) => console.error('[ticks]', e instanceof Error ? e.message : e));
  const [day, usd] = await Promise.all([lastDay().catch(() => new Map<string, Day>()), allUsd()]);
  const pairs = await pairsOf([...m.values()]);
  return rows.map((r) => { const x = m.get(r.mint) ?? null; return summary(r, withUsd(x, usdOf(usd, r)), day.get(r.mint), x ? pairs.get(x.quoteMint) : null); });
}

/** Every coin of one creator, read now: whoever has just launched wants to see it. */
export async function coinsBy(creator: string): Promise<CoinSummary[]> {
  if (isPlatformWallet(creator)) await syncPlatform();
  return withMarket(await (await db()).select().from(schema.coins).where(and(eq(schema.coins.creator, creator), eq(schema.coins.hidden, false))).orderBy(desc(schema.coins.createdAt)).limit(200));
}

export async function listCoins({ sort = 'newest', q = '', limit = 60, chain }: { sort?: CoinSort; q?: string; limit?: number; chain?: ChainId } = {}): Promise<CoinSummary[]> {
  let list: CoinSummary[];
  try { list = await allCoins(); } catch (e) { console.error('[coins]', e instanceof Error ? e.message : e); return []; }
  if (chain) list = list.filter((c) => c.chain === chain);
  const needle = q.trim().toLowerCase();
  if (needle) list = list.filter((c) => [c.name, c.symbol, c.mint, c.planckAddress].some((s) => s.toLowerCase().includes(needle)));
  if (sort === 'marketcap') list = [...list].sort((a, b) => capUsd(b) - capUsd(a));
  if (sort === 'graduating') list = [...list].sort((a, b) => key(b) - key(a));
  if (sort === 'trending') list = [...list].sort((a, b) => heat(b) - heat(a));
  if (sort === 'graduating') list = list.filter((c) => c.market && !c.market.graduated && c.market.progress !== null);
  if (sort === 'graduated') list = list.filter((c) => c.market?.graduated);
  return list.slice(0, limit);
}
const withUsd = (m: MarketState | null, usd: number | null): MarketState | null => m && { ...m, marketCapUsd: usd && m.marketCap > 0 ? m.marketCap * usd : null };
const usdOf = (usd: Record<ChainId, number | null>, r: Row) => usd[isChain(r.chain) ? r.chain : 'solana'];
// The weights are for prices in dollars. Without a dollar price, the native coin is used as if it cost 100.
const inUsd = (c: CoinSummary, n: number) => n * (c.market?.marketCapUsd && c.market.marketCap ? c.market.marketCapUsd / c.market.marketCap : 100);
const capUsd = (c: CoinSummary) => (c.market ? inUsd(c, c.market.marketCap) : -1);
/** Recent volume and movement first, then size. Simple on purpose, and nobody can pay for a place. */
const heat = (c: CoinSummary) => inUsd(c, c.volume24h) / 10 + Math.abs(c.change24h ?? 0) * 20 + Math.max(0, capUsd(c)) / 1000;
const key = (c: CoinSummary) => (c.market ? (c.market.graduated ? -0.5 : c.market.progress ?? -0.25) : -1);

export async function getCoin(mint: string): Promise<CoinSummary | null> {
  try {
    const m = isEvmAddress(mint) ? mint.toLowerCase() : new PublicKey(mint).toBase58();
    return await unstable_cache(async () => {
      const find = async () => (await (await db()).select().from(schema.coins).where(eq(schema.coins.mint, m)).limit(1))[0];
      let r = await find();
      if (!r && !isEvmAddress(m)) { await syncPlatform(); r = await find(); } // a new platform coin may not be listed yet
      if (!r || r.hidden) return null;
      const [market, day, usd] = await Promise.all([marketOf([r]), lastDay().catch(() => new Map<string, Day>()), allUsd()]);
      const x = market.get(m) ?? null;
      return summary(r, withUsd(x, usdOf(usd, r)), day.get(m), x ? (await pairsOf([x])).get(x.quoteMint) : null);
    }, ['coin-v6', m], { revalidate: 15, tags: [COINS] })();
  } catch { return null; }
}

export const getStats = async (): Promise<SiteStats> => {
  try { return await stats(); } catch { return { emitted24h: 0, emittedTotal: 0, sealedTotal: 0, signedTotal: 0 }; }
};
const stats = unstable_cache(async (): Promise<SiteStats> => {
  const d = await db();
  const since = new Date(Date.now() - 86_400_000), shown = eq(schema.coins.hidden, false);
  const [a, b, c, e] = await Promise.all([
    d.select({ n: count() }).from(schema.coins).where(and(shown, gte(schema.coins.createdAt, since))),
    d.select({ n: count() }).from(schema.coins).where(shown),
    d.select({ n: count() }).from(schema.coins).where(and(shown, isNotNull(schema.coins.vaultPda))),
    d.select({ n: count() }).from(schema.coins).where(and(shown, ne(schema.coins.planckAddress, ''))),
  ]);
  return { emitted24h: a[0].n, emittedTotal: b[0].n, sealedTotal: c[0].n, signedTotal: e[0].n };
}, ['stats-v3'], { revalidate: 15, tags: [COINS] });

/** Totals, the day's volume in dollars, and the newest trades of the last day. Only trades this site has already read. */
export async function getPulse(): Promise<Pulse> {
  const st = await getStats();
  try {
    const list = await allCoins(), by = new Map(list.map((c) => [c.mint, c]));
    const rate = (c: CoinSummary) => (c.market?.marketCapUsd && c.market.marketCap ? c.market.marketCapUsd / c.market.marketCap : null);
    let volume = 0, priced = false;
    for (const c of list) { const r = rate(c); if (r && c.volume24h) { volume += c.volume24h * r; priced = true; } }
    const rows = await (await db()).select().from(schema.trades).where(gte(schema.trades.at, new Date(Date.now() - 86_400_000))).orderBy(desc(schema.trades.at)).limit(40);
    const trades = rows.flatMap((t) => { const c = by.get(t.mint); return c ? [{ signature: t.signature, mint: c.mint, chain: c.chain, name: c.name, symbol: c.symbol, imageUrl: c.imageUrl, digest: c.digest, side: t.side === 'sell' ? 'sell' as const : 'buy' as const, amount: t.lamports / 1e9, at: new Date(t.at).toISOString() }] : []; }).slice(0, 14);
    return { stats: st, volumeUsd: priced ? volume : null, trades };
  } catch (e) { console.error('[pulse]', e instanceof Error ? e.message : e); return { stats: st, volumeUsd: null, trades: [] }; }
}
