import { NextResponse } from 'next/server';
import { isEvmChain } from '@/lib/chains';
import { evmRpc } from '@/lib/server/evm';
import { handler, HttpError, rateLimit, readJson } from '@/lib/server/http';

export const dynamic = 'force-dynamic';

/** Reading only. Transactions are sent by the wallet through its own node. */
const ALLOWED = new Set(['eth_chainId', 'eth_blockNumber', 'eth_call', 'eth_getBalance', 'eth_getCode', 'eth_estimateGas', 'eth_gasPrice', 'eth_maxPriorityFeePerGas', 'eth_feeHistory', 'eth_getTransactionReceipt', 'eth_getTransactionByHash', 'eth_getTransactionCount', 'eth_getBlockByNumber']);

export const POST = handler(async (req, ctx) => {
  const { chain } = await ctx.params;
  if (!isEvmChain(chain)) throw new HttpError(404, 'Not found.');
  rateLimit(req, 'evm', 300);
  const b = (await readJson(req, 60_000)) as any;
  if (!b || typeof b.method !== 'string' || !ALLOWED.has(b.method)) throw new HttpError(403, 'Method not allowed.');
  // Only the fields of one call are passed on. State overrides and the like are not.
  const j = await evmRpc(chain, { jsonrpc: '2.0', id: b.id ?? 1, method: b.method, params: Array.isArray(b.params) ? b.params.slice(0, 2) : [] });
  return NextResponse.json(j, { headers: { 'cache-control': 'no-store' } });
});
