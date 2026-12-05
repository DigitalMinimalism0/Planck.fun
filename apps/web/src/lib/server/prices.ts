import 'server-only';
import { unstable_cache } from 'next/cache';
import { CHAINS, type ChainId } from '../chains';

/** Price of a native coin in dollars, or null. Only used to show values and to compare coins; no transaction depends on it. */
const spot = unstable_cache(async (coin: string): Promise<number | null> => {
  try {
    const r = await fetch(`https://api.coinbase.com/v2/prices/${coin}-USD/spot`, { signal: AbortSignal.timeout(4000), cache: 'no-store' });
    const n = Number(((await r.json()) as { data?: { amount?: string } }).data?.amount);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch { return null; }
}, ['spot-v1'], { revalidate: 60 });

export const nativeUsd = (chain: ChainId) => spot(CHAINS[chain].coin);
export const solUsd = () => nativeUsd('solana');
export async function allUsd(): Promise<Record<ChainId, number | null>> {
  const [solana, bsc, robinhood] = await Promise.all([nativeUsd('solana'), nativeUsd('bsc'), nativeUsd('robinhood')]);
  return { solana, bsc, robinhood };
}

/** Price in the chain's native coin, from the open market. For coins that left their curve. */
export async function dexNative(chain: ChainId, tokens: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>(), best = new Map<string, number>();
  const usd = tokens.length ? await nativeUsd(chain) : null;
  if (!usd) return out;
  await Promise.all(Array.from({ length: Math.ceil(tokens.length / 30) }, async (_, i) => {
    try {
      const r = await fetch(`https://api.dexscreener.com/tokens/v1/${CHAINS[chain].dex}/${tokens.slice(i * 30, i * 30 + 30).join(',')}`, { signal: AbortSignal.timeout(6000), cache: 'no-store' });
      for (const x of (await r.json()) as any[]) {
        const t = String(x?.baseToken?.address ?? '').toLowerCase(), p = Number(x?.priceUsd), l = Number(x?.liquidity?.usd ?? 0);
        if (p > 0 && l >= (best.get(t) ?? -1)) { best.set(t, l); out.set(t, p / usd); }
      }
    } catch { /* no price */ }
  }));
  return out;
}
