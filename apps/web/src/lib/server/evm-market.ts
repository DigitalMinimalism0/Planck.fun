import 'server-only';
import { eq, sql } from 'drizzle-orm';
import { decodeEventLog, parseEventLogs, type Address, type Hex } from 'viem';
import { db, schema } from '@/db';
import type { EvmChain } from '../chains';
import type { MarketState } from '../types';
import { erc20, flapPortal, uniswap } from '../evm/abi';
import { NATIVE, SUPPLY, type Reader } from '../evm/common';
import { FLAP, flapQuote } from '../evm/flap';
import { POOL_MANAGER, ponsPoolId, ponsPrice, STATE_VIEW } from '../evm/pons';
import { evm } from './evm';
import { dexNative } from './prices';

const state = (price: number, progress: number | null, graduated: boolean): MarketState => ({ marketCap: price * SUPPLY, marketCapUsd: null, price, quoteMint: NATIVE, progress, graduated });

export async function evmMarkets(chain: EvmChain, tokens: string[]): Promise<Map<string, MarketState>> {
  const out = new Map<string, MarketState>();
  if (!tokens.length) return out;
  const c = evm(chain);
  if (chain === 'robinhood') {
    const r = await c.multicall({ contracts: tokens.map((t) => ({ address: STATE_VIEW, abi: uniswap, functionName: 'getSlot0' as const, args: [ponsPoolId(t as Address)] as const })) });
    r.forEach((x, i) => { if (x.status === 'success' && x.result[0] > 0n) out.set(tokens[i], state(ponsPrice(x.result[0]), null, false)); });
    return out;
  }
  const r = await c.multicall({ contracts: tokens.map((t) => ({ address: FLAP, abi: flapPortal, functionName: 'getTokenV8Safe' as const, args: [t as Address] as const })) });
  const open: string[] = [];
  r.forEach((x, i) => {
    if (x.status !== 'success' || x.result.status === 0) return;
    if (x.result.status === 1) out.set(tokens[i], state(Number(x.result.price) / 1e18, Math.min(1, Number(x.result.progress) / 1e18), false));
    else open.push(tokens[i]);
  });
  // After graduation the portal has no price. It comes from the open market, or else from a quote for a small buy.
  const px = await dexNative('bsc', open);
  await Promise.all(open.map(async (t) => {
    const p = px.get(t) ?? (await flapQuote(c, t as Address, 'buy', 10n ** 16n).then((n) => (n > 0n ? 1e16 / Number(n) : 0)).catch(() => 0));
    out.set(t, state(p, 1, true));
  }));
  return out;
}

export const flapGraduated = async (token: string) => (await evm('bsc').readContract({ address: FLAP, abi: flapPortal, functionName: 'getTokenV8Safe', args: [token as Address] })).status !== 1;

type Row = typeof schema.trades.$inferInsert;
/** Blocks per question. Public nodes of BNB Chain allow 10 000, about 75 minutes. */
const SPAN: Record<EvmChain, bigint> = { bsc: 9_500n, robinhood: 400_000n }, ROUNDS: Record<EvmChain, number> = { bsc: 24, robinhood: 8 };

const cursorOf = (mint: string) => `trades:${mint}`;

/** Reads the trades of one coin from where the last run stopped. Long histories take several runs. */
export async function syncEvmTrades(chain: EvmChain, mint: string, created: number) {
  const c = evm(chain), d = await db(), key = cursorOf(mint);
  const at = (await d.select().from(schema.cursors).where(eq(schema.cursors.wallet, key)).limit(1))[0];
  const head = (await c.getBlockNumber({ cacheTime: 0 })) - 2n; // two blocks behind: what is saved stays
  let from = BigInt(at ? at.slot + 1 : created), span = SPAN[chain];
  for (let n = 0; n < ROUNDS[chain] && from <= head; n++) {
    const to = from + span - 1n < head ? from + span - 1n : head;
    let rows: Row[];
    try { rows = chain === 'bsc' ? await flapTrades(c, mint as Address, from, to) : await ponsTrades(c, mint as Address, from, to); } catch (e) {
      if (span <= 500n) throw e;
      span /= 8n; continue; // too much for one question
    }
    if (rows.length) await d.insert(schema.trades).values(rows).onConflictDoNothing();
    await d.insert(schema.cursors).values({ wallet: key, signature: '', slot: Number(to) }).onConflictDoUpdate({ target: schema.cursors.wallet, set: { slot: sql`greatest(${schema.cursors.slot}, ${Number(to)})` } });
    from = to + 1n;
  }
}

async function inParts<A, B>(list: A[], n: number, fn: (a: A) => Promise<B>): Promise<B[]> {
  const out: B[] = [];
  for (let i = 0; i < list.length; i += n) out.push(...(await Promise.all(list.slice(i, i + n).map(fn))));
  return out;
}
const small = (wei: bigint) => Number(wei / 10n ** 9n), units = (raw: bigint) => Number(raw / 10n ** 12n);

/** Portal events carry no index. The token's own transfers from and to the portal lead to them. */
async function flapTrades(c: Reader, token: Address, fromBlock: bigint, toBlock: bigint): Promise<Row[]> {
  const event = erc20.find((x) => x.type === 'event' && x.name === 'Transfer')!;
  const [a, b] = await Promise.all([
    c.getLogs({ address: token, event: event as any, args: { from: FLAP } as any, fromBlock, toBlock }),
    c.getLogs({ address: token, event: event as any, args: { to: FLAP } as any, fromBlock, toBlock }),
  ]);
  const hashes = [...new Set([...a, ...b].map((l) => l.transactionHash as Hex))];
  const rows = await inParts(hashes, 4, (hash) => c.getTransactionReceipt({ hash }));
  return rows.flatMap((r) => parseEventLogs({ abi: flapPortal, eventName: ['TokenBought', 'TokenSold'], logs: r.logs }).filter((l) => l.address.toLowerCase() === FLAP.toLowerCase() && l.args.token.toLowerCase() === token).flatMap((l): Row[] => {
    const buy = l.eventName === 'TokenBought', who = buy ? (l.args as any).buyer : (l.args as any).seller, lamports = small(l.args.eth), tokens = units(l.args.amount);
    return lamports > 0 && tokens > 0 ? [{ signature: `${r.transactionHash}:${l.logIndex}`, mint: token, slot: Number(r.blockNumber), at: new Date(Number(l.args.ts) * 1000), side: buy ? 'buy' : 'sell', trader: String(who).toLowerCase(), lamports, tokens }] : [];
  }));
}

async function ponsTrades(c: Reader, token: Address, fromBlock: bigint, toBlock: bigint): Promise<Row[]> {
  const event = uniswap.find((x) => x.type === 'event' && x.name === 'Swap')!;
  const logs = await c.getLogs({ address: POOL_MANAGER, event: event as any, args: { id: ponsPoolId(token) } as any, fromBlock, toBlock });
  const times = new Map<bigint, number>(), who = new Map<string, string>();
  const blocks = [...new Set(logs.filter((l) => !(l as any).blockTimestamp).map((l) => l.blockNumber!))];
  await inParts(blocks, 4, async (n) => times.set(n, Number((await c.getBlock({ blockNumber: n })).timestamp)));
  await inParts([...new Set(logs.map((l) => l.transactionHash!))], 4, async (hash) => who.set(hash, (await c.getTransaction({ hash })).from.toLowerCase()));
  return logs.flatMap((l): Row[] => {
    const e = decodeEventLog({ abi: uniswap, eventName: 'Swap', data: l.data, topics: l.topics as any }).args as any;
    // Amounts are what the trader's side changed by: negative went into the pool.
    const eth = e.amount0 as bigint, tok = e.amount1 as bigint, buy = eth < 0n, abs = (x: bigint) => (x < 0n ? -x : x);
    const lamports = small(abs(eth)), tokens = units(abs(tok));
    if (!lamports || !tokens || eth < 0n === tok < 0n) return [];
    const ts = (l as any).blockTimestamp ? Number((l as any).blockTimestamp) : times.get(l.blockNumber!)!;
    return [{ signature: `${l.transactionHash}:${l.logIndex}`, mint: token, slot: Number(l.blockNumber), at: new Date(ts * 1000), side: buy ? 'buy' : 'sell', trader: who.get(l.transactionHash!)!, lamports, tokens }];
  });
}
