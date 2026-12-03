import 'server-only';
import { unstable_cache } from 'next/cache';
import { asc, desc, eq, gte, lt } from 'drizzle-orm';
import { PublicKey, type VersionedTransactionResponse } from '@solana/web3.js';
import { db, schema } from '@/db';
import type { Trade } from '../types';
import { connection } from './rpc';

const DAY = 86_400_000;
const WSOL = 'So11111111111111111111111111111111111111112';
const SUPPLY = 1e9; // every pump.fun coin has one billion tokens

/** SOL price in dollars, or null. Only used to show values; nothing depends on it. */
export const solUsd = unstable_cache(async (): Promise<number | null> => {
  try {
    const r = await fetch('https://api.coinbase.com/v2/prices/SOL-USD/spot', { signal: AbortSignal.timeout(4000), cache: 'no-store' });
    const n = Number(((await r.json()) as { data?: { amount?: string } }).data?.amount);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch { return null; }
}, ['sol-usd-v1'], { revalidate: 60 });

/** Saves a point per coin when it moved. Also drops points older than 8 days. */
export async function recordTicks(caps: Map<string, number>) {
  if (!caps.size) return;
  const d = await db(), now = new Date();
  const last = new Map<string, number>();
  for (const t of await d.select().from(schema.ticks).where(gte(schema.ticks.at, new Date(+now - DAY))).orderBy(asc(schema.ticks.at))) last.set(t.mint, t.cap);
  const rows = [...caps].filter(([m, cap]) => cap > 0 && (last.get(m) === undefined || Math.abs(last.get(m)! - cap) / cap > 1e-4)).map(([mint, cap]) => ({ mint, at: now, cap }));
  if (rows.length) await d.insert(schema.ticks).values(rows).onConflictDoNothing();
  if (Math.random() < 0.02) await d.delete(schema.ticks).where(lt(schema.ticks.at, new Date(+now - 8 * DAY)));
}

export interface Day { spark: number[]; change: number | null; volumeSol: number }
/** Last 24 hours of every coin, from saved trades and points. */
export async function lastDay(): Promise<Map<string, Day>> {
  const d = await db(), since = new Date(Date.now() - DAY);
  const [tr, tk] = await Promise.all([
    d.select().from(schema.trades).where(gte(schema.trades.at, since)).orderBy(asc(schema.trades.at)).limit(20_000),
    d.select().from(schema.ticks).where(gte(schema.ticks.at, since)).orderBy(asc(schema.ticks.at)).limit(20_000),
  ]);
  const pts = new Map<string, { t: number; cap: number }[]>(), vol = new Map<string, number>();
  const add = (m: string, t: number, cap: number) => { const a = pts.get(m); if (a) a.push({ t, cap }); else pts.set(m, [{ t, cap }]); };
  for (const x of tr) { add(x.mint, +new Date(x.at), capOf(x)); vol.set(x.mint, (vol.get(x.mint) ?? 0) + x.lamports / 1e9); }
  for (const x of tk) add(x.mint, +new Date(x.at), x.cap);
  const out = new Map<string, Day>();
  for (const [m, a] of pts) {
    a.sort((p, q) => p.t - q.t);
    const caps = a.map((p) => p.cap), step = Math.max(1, caps.length / 40);
    const spark = caps.length <= 40 ? caps : Array.from({ length: 40 }, (_, i) => caps[Math.min(caps.length - 1, Math.round((i + 1) * step) - 1)]);
    out.set(m, { spark: spark.map((v) => Math.round(v * 100) / 100), change: caps.length > 1 ? caps[caps.length - 1] / caps[0] - 1 : null, volumeSol: vol.get(m) ?? 0 });
  }
  return out;
}
const capOf = (x: { lamports: number; tokens: number }) => (x.lamports / 1e9 / (x.tokens / 1e6)) * SUPPLY;

type TradeRow = typeof schema.trades.$inferInsert;

/** What a transaction did to a bonding curve: tokens out and SOL in is a buy, the other way round a sale. */
export function tradeOf(tx: VersionedTransactionResponse, mint: string, curve: string, rent: number): TradeRow | null {
  if (!tx.meta || tx.meta.err || !tx.blockTime) return null;
  const keys = tx.transaction.message.getAccountKeys({ accountKeysFromLookups: tx.meta.loadedAddresses ?? undefined });
  let i = -1;
  for (let k = 0; k < keys.length; k++) if (keys.get(k)!.toBase58() === curve) { i = k; break; }
  if (i < 0) return null;
  const tok = (list: typeof tx.meta.postTokenBalances, m: string) => (list ?? []).filter((b) => b.owner === curve && b.mint === m).reduce((s, b) => s + BigInt(b.uiTokenAmount.amount), 0n);
  const created = tx.meta.preBalances[i] === 0;
  const before = created ? 10n ** 15n : tok(tx.meta.preTokenBalances, mint); // a new curve starts with the whole supply
  const tokens = Number(before - tok(tx.meta.postTokenBalances, mint));
  const native = tx.meta.postBalances[i] - tx.meta.preBalances[i] - (created ? rent : 0);
  const wrapped = Number(tok(tx.meta.postTokenBalances, WSOL) - tok(tx.meta.preTokenBalances, WSOL));
  const sol = native + wrapped;
  // Both must move in opposite directions. Anything else (fees, migration) is not a trade.
  if (tokens === 0 || sol === 0 || tokens > 0 !== sol > 0) return null;
  return {
    signature: tx.transaction.signatures[0], mint, slot: tx.slot, at: new Date(tx.blockTime * 1000), side: tokens > 0 ? 'buy' : 'sell',
    trader: keys.get(0)!.toBase58(), lamports: Math.abs(sol), tokens: Math.abs(tokens),
  };
}

const running = new Map<string, { at: number; p: Promise<void> }>();
/** Brings the saved trades of a coin up to date, at most every 6 seconds per instance. */
export function syncTrades(mint: string): Promise<void> {
  const r = running.get(mint);
  if (r && Date.now() - r.at < 6000) return r.p;
  const p = sync(mint).catch((e) => console.error('[trades]', e instanceof Error ? e.message : e));
  if (running.size > 2000) running.clear();
  running.set(mint, { at: Date.now(), p });
  return p;
}

async function sync(mint: string) {
  const { bondingCurvePda } = await import('@pump-fun/pump-sdk');
  const c = connection(), curve = bondingCurvePda(new PublicKey(mint)), d = await db();
  const newest = (await d.select().from(schema.trades).where(eq(schema.trades.mint, mint)).orderBy(desc(schema.trades.slot)).limit(1))[0];
  const sigs = (await c.getSignaturesForAddress(curve, { limit: 200, until: newest?.signature }, 'confirmed')).filter((s) => !s.err);
  if (!sigs.length) return;
  const info = await c.getAccountInfo(curve);
  const rent = info ? await c.getMinimumBalanceForRentExemption(info.data.length) : 0;
  const rows: TradeRow[] = [];
  for (let k = 0; k < sigs.length; k += 10) {
    const part = await Promise.all(sigs.slice(k, k + 10).map((s) => c.getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' })));
    for (const tx of part) { const t = tx && tradeOf(tx, mint, curve.toBase58(), rent); if (t) rows.push(t); }
  }
  if (rows.length) await d.insert(schema.trades).values(rows).onConflictDoNothing();
}

export async function tradesOf(mint: string, limit = 50): Promise<{ list: Trade[]; points: [number, number, number][] }> {
  const d = await db();
  const rows = await d.select().from(schema.trades).where(eq(schema.trades.mint, mint)).orderBy(desc(schema.trades.slot), desc(schema.trades.at)).limit(1000);
  const list = rows.slice(0, limit).map((r): Trade => ({
    signature: r.signature, at: new Date(r.at).toISOString(), side: r.side === 'sell' ? 'sell' : 'buy', trader: r.trader,
    sol: r.lamports / 1e9, tokens: r.tokens / 1e6, cap: capOf(r),
  }));
  // [seconds, market cap in SOL, volume in SOL], oldest first
  const points = rows.map((r): [number, number, number] => [Math.floor(+new Date(r.at) / 1000), round(capOf(r)), round(r.lamports / 1e9)]).reverse();
  return { list, points };
}
const round = (n: number) => Math.round(n * 1e4) / 1e4;
