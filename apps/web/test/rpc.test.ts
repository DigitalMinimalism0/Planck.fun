import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));

const OWN = 'https://own.example/key', SHARED = 'https://shared.example', PUBLIC = 'https://api.mainnet-beta.solana.com';
const answer = (status: number) => new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: status }), { status });

/** A fresh copy of the module, so that no node is resting from the test before. */
async function load(env: Record<string, string | undefined>) {
  vi.resetModules();
  for (const k of ['RPC_URL', 'SOLANA_RPC_URL']) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
  return { ...(await import('@/lib/server/env')), ...(await import('@/lib/server/rpc')) };
}

describe('the Solana nodes', () => {
  const kept = { RPC_URL: process.env.RPC_URL, SOLANA_RPC_URL: process.env.SOLANA_RPC_URL };
  let asked: string[];
  beforeEach(() => { asked = []; });
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); Object.assign(process.env, kept); for (const [k, v] of Object.entries(kept)) if (v === undefined) delete process.env[k]; });
  const net = (by: Record<string, number | 'down'>) => vi.stubGlobal('fetch', vi.fn(async (u: string) => {
    asked.push(u);
    if (by[u] === 'down') throw new Error('fetch failed');
    return answer((by[u] as number | undefined) ?? 200);
  }));

  it('lists the own node, the shared one and the public one', async () => {
    expect((await load({ RPC_URL: OWN, SOLANA_RPC_URL: SHARED })).rpcUrls()).toEqual([OWN, SHARED, PUBLIC]);
    expect((await load({ RPC_URL: OWN, SOLANA_RPC_URL: OWN })).rpcUrls()).toEqual([OWN, PUBLIC]);
    expect((await load({})).rpcUrls()).toEqual([PUBLIC]);
  });

  it('never mixes a local chain or a test network with mainnet', async () => {
    expect((await load({ RPC_URL: 'http://127.0.0.1:8899', SOLANA_RPC_URL: SHARED })).rpcUrls()).toEqual(['http://127.0.0.1:8899']);
    expect((await load({ RPC_URL: 'https://api.devnet.solana.com' })).rpcUrls()).toEqual(['https://api.devnet.solana.com']);
  });

  it('asks the next node when the first is out of quota, and lets the first rest', async () => {
    const m = await load({ RPC_URL: OWN, SOLANA_RPC_URL: SHARED });
    net({ [OWN]: 429 });
    expect((await m.rpcFetch('{}')).status).toBe(200);
    expect(asked).toEqual([OWN, SHARED]);
    await m.rpcFetch('{}');
    expect(asked).toEqual([OWN, SHARED, SHARED]);
  });

  it('comes back to the first node after its rest', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const m = await load({ RPC_URL: OWN, SOLANA_RPC_URL: SHARED });
    net({ [OWN]: 'down' });
    await m.rpcFetch('{}');
    vi.setSystemTime(Date.now() + 31_000);
    net({});
    await m.rpcFetch('{}');
    expect(asked.at(-1)).toBe(OWN);
  });

  it('passes on an answer about the call itself', async () => {
    const m = await load({ RPC_URL: OWN });
    net({ [OWN]: 400 });
    expect((await m.rpcFetch('{}')).status).toBe(400);
    expect(asked).toEqual([OWN]);
  });

  it('gives the last refusal when every node refuses', async () => {
    const m = await load({ RPC_URL: OWN });
    net({ [OWN]: 429, [PUBLIC]: 503 });
    expect((await m.rpcFetch('{}')).status).toBe(503);
    expect(asked).toEqual([OWN, PUBLIC]);
  });
});
