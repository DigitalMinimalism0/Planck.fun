import 'server-only';
import { Connection } from '@solana/web3.js';
import { rpcUrl, rpcUrls } from './env';

const resting = new Map<string, number>(), REST = 30_000;

/**
 * Sends one JSON-RPC body to the first node that answers. A node that is out of quota, refuses or is down rests for
 * half a minute, and the next one is asked. An answer about the call itself is passed on as it is.
 */
export async function rpcFetch(body: string, timeout = 30_000): Promise<Response> {
  const now = Date.now(), all = rpcUrls(), awake = all.filter((u) => (resting.get(u) ?? 0) < now);
  let last: unknown = new Error('No node answered');
  for (const u of awake.length ? awake : all) {
    try {
      const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(timeout), cache: 'no-store' });
      if (r.status !== 429 && r.status !== 401 && r.status !== 403 && r.status < 500) return r;
      last = r;
    } catch (e) { last = e; }
    resting.set(u, now + REST);
  }
  if (last instanceof Response) return last;
  throw last;
}

let c: Connection | undefined;
export const connection = () => (c ??= new Connection(rpcUrl(), {
  commitment: 'confirmed', disableRetryOnRateLimit: true,
  fetch: ((_url: unknown, init?: { body?: unknown }) => rpcFetch(String(init?.body ?? ''))) as unknown as typeof fetch,
}));

/** Small RPC plans answer 429 quickly, and the shared connection does not retry. */
export async function patient<T>(call: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await call(); } catch (e) {
      if (i >= 4 || !/429|Too many requests/i.test(String(e))) throw e;
      await new Promise((r) => setTimeout(r, 400 * 2 ** i + Math.random() * 300));
    }
  }
}
