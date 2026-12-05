import 'server-only';
import { unstable_cache } from 'next/cache';
import { PublicKey } from '@solana/web3.js';
import type { QuotePair } from '../types';
import { WSOL } from '../shared/pump';
import { solUsd } from './prices';
import { rpcUrl } from './env';
import { connection, patient } from './rpc';

/** What a coin can be paired with: SOL, plus every token that pump.fun itself accepts. Nothing here is our own list. */
const SOL = (usd: number | null): QuotePair => ({ mint: WSOL, symbol: 'SOL', name: 'Solana', image: '/chains/solana.svg', decimals: 9, kind: 'sol', priceUsd: usd });

interface Dex { symbol: string; name: string; image: string; priceUsd: number | null; liquidity: number; volume: number }
/** Names, prices and icons from DexScreener. Only used to show things; no transaction depends on it. */
async function dex(mints: string[]): Promise<Map<string, Dex>> {
  const out = new Map<string, Dex>();
  const parts = Array.from({ length: Math.ceil(mints.length / 30) }, (_, i) => mints.slice(i * 30, i * 30 + 30));
  await Promise.all(parts.map(async (p) => {
    try {
      const r = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${p.join(',')}`, { signal: AbortSignal.timeout(6000), cache: 'no-store' });
      for (const x of (await r.json()) as any[]) {
        const m = String(x?.baseToken?.address ?? ''), liquidity = Number(x?.liquidity?.usd ?? 0), price = Number(x?.priceUsd);
        const old = out.get(m), volume = (old?.volume ?? 0) + Number(x?.volume?.h24 ?? 0);
        if (old && old.liquidity >= liquidity) { old.volume = volume; continue; }
        out.set(m, { symbol: String(x.baseToken.symbol ?? ''), name: String(x.baseToken.name ?? ''), image: String(x?.info?.imageUrl ?? old?.image ?? ''), priceUsd: price > 0 ? price : null, liquidity, volume });
      }
    } catch { /* shown without a price */ }
  }));
  return out;
}

/** Names and icons from the token list of the RPC provider. Plain nodes do not offer it; DexScreener is used then. */
async function assets(mints: string[]): Promise<Map<string, { symbol: string; name: string; image: string }>> {
  const out = new Map<string, { symbol: string; name: string; image: string }>();
  const url = process.env.HELIUS_API_KEY ? `https://mainnet.helius-rpc.com/?api-key=${process.env.HELIUS_API_KEY}` : rpcUrl();
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getAssetBatch', params: { ids: mints } }), signal: AbortSignal.timeout(10_000), cache: 'no-store' });
    for (const a of ((await r.json()).result ?? []) as any[]) if (a?.id) out.set(a.id, { symbol: String(a.content?.metadata?.symbol ?? ''), name: String(a.content?.metadata?.name ?? ''), image: String(a.content?.links?.image ?? '') });
  } catch { /* DexScreener covers it */ }
  return out;
}

const https = (u: string) => (/^https:\/\//.test(u) ? u : '');
const clean = (s: string, n: number) => s.replace(/[\u0000-\u001f\u007f​-‏‪-‮⁠-⁩]/g, '').trim().slice(0, n);

const listed = unstable_cache(async (): Promise<(QuotePair & { rank: number })[]> => {
  const { OnlinePumpSdk } = await import('@pump-fun/pump-sdk');
  const c = connection(), on = new OnlinePumpSdk(c);
  const mints = (await patient(() => on.fetchSupportedQuoteMints())).map((x) => x.mint.toBase58()).filter((m) => m !== WSOL);
  const keys = mints.map((m) => new PublicKey(m));
  const infos = (await Promise.all(Array.from({ length: Math.ceil(keys.length / 100) }, (_, i) => patient(() => c.getMultipleAccountsInfo(keys.slice(i * 100, i * 100 + 100)))))).flat();
  const [a, d] = await Promise.all([assets(mints), dex(mints)]);
  return mints.flatMap((mint, i) => {
    const info = infos[i]; if (!info || info.data.length < 82) return [];
    const x = a.get(mint), y = d.get(mint), full = clean(x?.name || y?.name || '', 80);
    const stock = /xStock$|Backpack Securities$|Ondo Tokenized$/i.test(full);
    return [{
      mint, symbol: clean(x?.symbol || y?.symbol || mint.slice(0, 4), 12), name: clean(full.replace(/\s*(-\s*Backpack Securities|xStock|\(?Ondo Tokenized\)?)$/i, '').replace(/\s*(Common Stock|Corporation|Corp\.?|Inc\.?|N\.V\.|Group Corp\.)\s*$/i, ''), 40) || 'Token',
      image: https(y?.image || '') || https(x?.image || ''), decimals: info.data[44], kind: stock ? ('stock' as const) : ('crypto' as const),
      priceUsd: y?.priceUsd ?? null, rank: (y?.volume ?? 0) + (y?.liquidity ?? 0),
    }];
  }).sort((p, q) => q.rank - p.rank);
}, ['quotes-v2'], { revalidate: 600 });

/** Prices move faster than the list of tokens. */
const prices = unstable_cache(async (mints: string[]): Promise<Record<string, number>> => {
  const d = await dex(mints), out: Record<string, number> = {};
  for (const [m, v] of d) if (v.priceUsd) out[m] = v.priceUsd;
  return out;
}, ['quote-prices-v1'], { revalidate: 60 });

export async function listQuotes(): Promise<QuotePair[]> {
  const usd = await solUsd();
  try {
    const all = await listed();
    return [SOL(usd), ...all.map(({ rank: _, ...p }) => p)];
  } catch (e) { console.error('[quotes]', e instanceof Error ? e.message : e); return [SOL(usd)]; }
}

/** One pair, for a coin that is already paired with it or for a pasted address. null = not a token. */
export const quoteOf = unstable_cache(async (mint: string): Promise<QuotePair | null> => {
  if (mint === WSOL) return SOL(await solUsd());
  const hit = (await listQuotes()).find((q) => q.mint === mint);
  if (hit) return hit;
  const info = await patient(() => connection().getAccountInfo(new PublicKey(mint)));
  if (!info || info.data.length < 82) return null;
  const [a, d] = await Promise.all([assets([mint]), dex([mint])]);
  const x = a.get(mint), y = d.get(mint);
  return { mint, symbol: clean(x?.symbol || y?.symbol || mint.slice(0, 4), 12), name: clean(x?.name || y?.name || 'Token', 40), image: https(y?.image || '') || https(x?.image || ''), decimals: info.data[44], kind: 'coin', priceUsd: y?.priceUsd ?? null };
}, ['quote-v2'], { revalidate: 600 });

/** How many SOL one whole unit of each token is worth. Missing = not known. */
export async function solPrices(mints: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>(), want = [...new Set(mints)].filter((m) => m !== WSOL).sort();
  if (!want.length) return out;
  const [usd, p] = await Promise.all([solUsd(), prices(want)]);
  if (usd) for (const m of want) if (p[m]) out.set(m, p[m] / usd);
  return out;
}

/** Whether pump.fun accepts this token as a pair right now, and the token itself. */
export async function checkQuote(mint: string): Promise<QuotePair | null> {
  const q = await quoteOf(mint);
  if (!q || q.kind !== 'coin') return q;
  const { OnlinePumpSdk } = await import('@pump-fun/pump-sdk');
  try { await new OnlinePumpSdk(connection()).resolveQuoteMint(new PublicKey(mint)); return q; } catch { return null; }
}
