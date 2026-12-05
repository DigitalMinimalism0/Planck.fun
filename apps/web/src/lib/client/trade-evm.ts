'use client';
import { useCallback, useEffect, useState } from 'react';
import { maxUint256, type Address, type Hex } from 'viem';
import { encodeFunctionData } from 'viem';
import type { EvmChain } from '../chains';
import { erc20, flapPortal, permit2Abi } from '../evm/abi';
import { FLAP, flapPermitData, flapPermitTypes, flapQuote, flapSwap } from '../evm/flap';
import { PERMIT2, permit2Domain, permit2Types, ponsQuote, ponsSwap, ROUTER, type Permit } from '../evm/pons';
import { reader, readableEvm, send, signTyped, useEvmWallet } from './evm';
import type { TradeState } from './trade';
import { rawOf, textOf } from './units';

const D = 18;
/** Buying and selling on Flap and Pons. Same shape as useTrade. */
export function useTradeEvm(chain: EvmChain, mint: string) {
  const { address: me } = useEvmWallet(), token = mint as Address;
  const [state, setState] = useState<TradeState | null>(null), [slippage, setSlippage] = useState(3), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const c = reader(chain);
    try {
      const [bal, native, st] = await Promise.all([
        me ? c.readContract({ address: token, abi: erc20, functionName: 'balanceOf', args: [me] }) : 0n, me ? c.getBalance({ address: me }) : null,
        chain === 'bsc' ? c.readContract({ address: FLAP, abi: flapPortal, functionName: 'getTokenV8Safe', args: [token] }) : null,
      ]);
      const open = chain === 'robinhood' || st?.status === 1 || st?.status === 4;
      setState({ via: !open ? 'none' : chain === 'robinhood' || st?.status === 4 ? 'market' : 'curve', balance: textOf(bal, D), sol: native === null ? null : textOf(native, D) });
    } catch { setState({ via: 'none', balance: '0', sol: null }); }
  }, [chain, token, me]);
  useEffect(() => { void refresh(); }, [refresh]);

  const price = useCallback(async (side: 'buy' | 'sell', text: string) => {
    const raw = rawOf(text, D);
    if (!raw) return null;
    return { raw, out: chain === 'bsc' ? await flapQuote(reader(chain), token, side, raw) : await ponsQuote(reader(chain), token, side, raw) };
  }, [chain, token]);
  const ask = async (side: 'buy' | 'sell', text: string) => { try { const q = await price(side, text); return q ? textOf(q.out, D) : null; } catch (e) { throw new Error(readableEvm(e)); } };

  const trade = async (side: 'buy' | 'sell', text: string) => {
    setBusy(true); setError(null);
    try {
      if (!me) throw new Error('Connect a wallet first.');
      const c = reader(chain), q = await price(side, text);
      if (!q || q.out === 0n) throw new Error('Nothing to trade.');
      if (side === 'sell' && (await c.readContract({ address: token, abi: erc20, functionName: 'balanceOf', args: [me] })) < q.raw) throw new Error('You do not hold that many tokens.');
      const hash = chain === 'bsc' ? await viaFlap(side, q.raw, q.out, me) : await viaPons(side, q.raw, q.out, me);
      void refresh();
      return hash as string;
    } catch (e) { const m = readableEvm(e); setError(m); throw new Error(m); } finally { setBusy(false); }
  };

  async function viaFlap(side: 'buy' | 'sell', raw: bigint, out: bigint, owner: Address): Promise<Hex> {
    if (side === 'buy') return send('bsc', flapSwap(token, 'buy', raw, out, slippage));
    const c = reader('bsc'), allowed = await c.readContract({ address: token, abi: erc20, functionName: 'allowance', args: [owner, FLAP] });
    let permit: Hex = '0x';
    if (allowed < raw) {
      // Signed for exactly this sale, instead of a transaction of its own.
      const [nonce, name] = await Promise.all([c.readContract({ address: token, abi: erc20, functionName: 'nonces', args: [owner] }), c.readContract({ address: token, abi: erc20, functionName: 'name' })]);
      const until = BigInt(Math.floor(Date.now() / 1000) + 1200);
      const sig = await signTyped('bsc', { domain: { name, version: '1', chainId: 56, verifyingContract: token }, types: flapPermitTypes as any, primaryType: 'Permit', message: { owner, spender: FLAP, value: raw, nonce, deadline: until } });
      permit = flapPermitData(owner, raw, until, sig);
    }
    return send('bsc', flapSwap(token, 'sell', raw, out, slippage, permit));
  }

  async function viaPons(side: 'buy' | 'sell', raw: bigint, out: bigint, owner: Address): Promise<Hex> {
    if (side === 'buy') return send('robinhood', ponsSwap(token, 'buy', raw, out, slippage));
    const c = reader('robinhood');
    // Uniswap's Permit2 has to be allowed once per coin. Each sale is then signed for its exact amount.
    if ((await c.readContract({ address: token, abi: erc20, functionName: 'allowance', args: [owner, PERMIT2] })) < raw) {
      await send('robinhood', { to: token, value: 0n, data: encodeFunctionData({ abi: erc20, functionName: 'approve', args: [PERMIT2, maxUint256] }) });
    }
    const [, , nonce] = await c.readContract({ address: PERMIT2, abi: permit2Abi, functionName: 'allowance', args: [owner, token, ROUTER] });
    const until = Math.floor(Date.now() / 1000) + 1200;
    const permit: Permit = { details: { token, amount: raw, expiration: until, nonce }, spender: ROUTER, sigDeadline: BigInt(until) };
    const sig = await signTyped('robinhood', { domain: permit2Domain as any, types: permit2Types as any, primaryType: 'PermitSingle', message: permit as any });
    return send('robinhood', ponsSwap(token, 'sell', raw, out, slippage, { permit, sig }));
  }

  return { state, busy, error, slippage, setSlippage, quoteBuy: (t: string) => ask('buy', t), quoteSell: (t: string) => ask('sell', t), buy: (t: string) => trade('buy', t), sell: (t: string) => trade('sell', t) };
}
