import 'server-only';
import { createPublicClient, custom, defineChain } from 'viem';
import { CHAINS, type EvmChain } from '../chains';
import type { Reader } from '../evm/common';

/** Own node first (shared environment variables), then public ones. Never sent to the browser. */
function urls(chain: EvmChain): string[] {
  const own = chain === 'bsc' ? process.env.BSC_RPC_URL : process.env.ROBINHOOD_RPC_URL;
  if (own && isCopy(own)) return [own];
  return [...(own && /^https?:\/\//.test(own) ? [own] : []), ...CHAINS[chain].rpcs];
}
/** A copy of the chain on this machine, for tests. Mixing it with the real chain would give nonsense. */
const isCopy = (u: string) => /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u);
const resting = new Map<string, number>();

/** Asks the nodes one after the other. A node that fails rests for a minute. */
export async function evmRpc(chain: EvmChain, body: unknown, timeout = 12_000): Promise<any> {
  const now = Date.now(), all = urls(chain), awake = all.filter((u) => (resting.get(u) ?? 0) < now);
  let last: unknown = new Error('No node answered');
  for (const u of awake.length ? awake : all) {
    try {
      const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(isCopy(u) ? 60_000 : timeout), cache: 'no-store' });
      const j = await r.json().catch(() => null);
      if (!j || (!r.ok && !j?.error)) throw new Error(`HTTP ${r.status}`);
      // A node that limits or refuses is skipped. An answer about the call itself (a revert) is the answer.
      const e = Array.isArray(j) ? j.find((x) => x?.error)?.error : j.error;
      if (e && /rate|limit|too many|capacity|unauthori|forbidden|archive|historical|trie node|not available|internal error|timeout/i.test(String(e.message)) && !/revert/i.test(String(e.message))) { last = new Error(String(e.message)); continue; }
      return j;
    } catch (e) { last = e; resting.set(u, now + 60_000); }
  }
  throw last;
}

const clients = new Map<EvmChain, Reader>();
export function evm(chain: EvmChain): Reader {
  let c = clients.get(chain);
  if (!c) {
    const i = CHAINS[chain];
    const def = defineChain({ id: i.evm, name: i.name, nativeCurrency: { name: i.coinName, symbol: i.coin, decimals: 18 }, rpcUrls: { default: { http: [] } }, contracts: { multicall3: { address: '0xcA11bde05977b3631167028862bE2a173976CA11' } } });
    let id = 0;
    c = createPublicClient({
      chain: def,
      transport: custom({
        async request({ method, params }) {
          const j = await evmRpc(chain, { jsonrpc: '2.0', id: ++id, method, params });
          if (j.error) throw Object.assign(new Error(String(j.error.message ?? 'RPC error')), { code: j.error.code, data: j.error.data });
          return j.result;
        },
      }, { retryCount: 1 }),
    }) as Reader;
    clients.set(chain, c);
  }
  return c;
}
