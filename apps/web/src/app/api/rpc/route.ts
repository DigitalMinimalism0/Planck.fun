import { NextResponse } from 'next/server';
import { handler, HttpError, rateLimit, readJson } from '@/lib/server/http';
import { rpcUrl } from '@/lib/server/env';
import { publicConfig } from '@/lib/config';

export const dynamic = 'force-dynamic';

/** Only what the app needs, so this cannot be used as somebody's free RPC. */
const ALLOWED = new Set([
  'getAccountInfo', 'getMultipleAccounts', 'getBalance', 'getLatestBlockhash', 'getBlockHeight', 'getEpochInfo',
  'getSignatureStatuses', 'getSignaturesForAddress', 'getTransaction', 'getTokenAccountsByOwner', 'getTokenAccountBalance',
  'getTokenLargestAccounts', 'getTokenSupply', 'getMinimumBalanceForRentExemption', 'getRecentPrioritizationFees',
  'getProgramAccounts', 'getFeeForMessage', 'simulateTransaction', 'sendTransaction', 'getVersion', 'getSlot', 'getGenesisHash',
]);

export const POST = handler(async (req) => {
  rateLimit(req, 'rpc', 300);
  const body = await readJson(req, 60_000);
  const calls = Array.isArray(body) ? body : [body];
  if (calls.length === 0 || calls.length > 20) throw new HttpError(400, 'Too many calls in one request.');
  for (const c of calls as any[]) {
    if (!c || typeof c.method !== 'string' || !ALLOWED.has(c.method)) throw new HttpError(403, 'Method not allowed.');
    // A full scan of a big program is expensive. Only our own program may be scanned.
    if (c.method === 'getProgramAccounts' && (!publicConfig.programId || c.params?.[0] !== publicConfig.programId)) throw new HttpError(403, 'Program not allowed.');
  }
  const r = await fetch(rpcUrl(), {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000), cache: 'no-store',
  });
  return new NextResponse(await r.text(), { status: r.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
});
