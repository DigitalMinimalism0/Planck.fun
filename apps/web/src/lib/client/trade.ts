'use client';
import { useCallback, useEffect, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { PublicKey } from '@solana/web3.js';
import { getAssociatedTokenAddressSync, NATIVE_MINT } from '@solana/spl-token';
import { conn } from './connection';
import { budget, buildTx, priorityFee, readable, sendAndConfirm } from './tx';
import { rawOf, textOf } from './units';

const SLIPPAGE = 3; // percent
export interface TradeState { curve: 'active' | 'complete' | 'missing'; balance: string }

async function load(mint: PublicKey, user: PublicKey | null) {
  const { OnlinePumpSdk, PUMP_SDK, bondingCurvePda } = await import('@pump-fun/pump-sdk');
  const c = conn();
  const mintInfo = await c.getAccountInfo(mint);
  if (!mintInfo) throw new Error('This mint does not exist.');
  const tokenProgram = mintInfo.owner;
  const ata = user ? getAssociatedTokenAddressSync(mint, user, true, tokenProgram) : null;
  const [curveInfo, ataInfo] = await c.getMultipleAccountsInfo([bondingCurvePda(mint), ata ?? bondingCurvePda(mint)]);
  const curve = curveInfo ? PUMP_SDK.decodeBondingCurve(curveInfo) : null;
  return {
    on: new OnlinePumpSdk(c), curve, curveInfo, ataInfo: ata ? ataInfo : null, tokenProgram,
    balance: ata && ataInfo ? ataInfo.data.readBigUInt64LE(64) : 0n,
  };
}

export function useTrade(mint: string) {
  const { publicKey, signTransaction } = useWallet();
  const [state, setState] = useState<TradeState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const s = await load(new PublicKey(mint), publicKey);
      setState({ curve: !s.curve ? 'missing' : s.curve.complete || s.curve.virtualTokenReserves.isZero() ? 'complete' : 'active', balance: textOf(s.balance, 6) });
    } catch { setState({ curve: 'missing', balance: '0' }); }
  }, [mint, publicKey]);
  useEffect(() => { void refresh(); }, [refresh]);

  const price = useCallback(async (side: 'buy' | 'sell', text: string) => {
    const raw = rawOf(text, side === 'buy' ? 9 : 6);
    if (!raw) return null;
    const [{ getBuyTokenAmountFromSolAmount, getSellSolAmountFromTokenAmount }, { default: BN }] = await Promise.all([import('@pump-fun/pump-sdk'), import('bn.js')]);
    const s = await load(new PublicKey(mint), publicKey);
    if (!s.curve || s.curve.complete) return null;
    const [global, feeConfig] = await Promise.all([s.on.fetchGlobal(), s.on.fetchFeeConfig()]);
    const amount = new BN(raw.toString());
    const common = { global, feeConfig, mintSupply: s.curve.tokenTotalSupply, bondingCurve: s.curve, amount };
    const out = side === 'buy' ? getBuyTokenAmountFromSolAmount({ ...common, quoteMint: NATIVE_MINT }) : getSellSolAmountFromTokenAmount(common);
    return { s, global, in: amount, out };
  }, [mint, publicKey]);

  const trade = async (side: 'buy' | 'sell', text: string) => {
    setBusy(true); setError(null);
    try {
      if (!publicKey || !signTransaction) throw new Error('Connect a wallet first.');
      const q = await price(side, text);
      if (!q || q.out.isZero()) throw new Error('Nothing to trade.');
      if (side === 'sell' && q.s.balance < BigInt(q.in.toString())) throw new Error('You do not hold that many tokens.');
      const { PUMP_SDK } = await import('@pump-fun/pump-sdk');
      const m = new PublicKey(mint);
      const base = { global: q.global, bondingCurveAccountInfo: q.s.curveInfo!, bondingCurve: q.s.curve!, mint: m, user: publicKey, slippage: SLIPPAGE, tokenProgram: q.s.tokenProgram };
      const ixs = side === 'buy'
        ? await PUMP_SDK.buyInstructions({ ...base, associatedUserAccountInfo: q.s.ataInfo, amount: q.out, solAmount: q.in })
        : await PUMP_SDK.sellInstructions({ ...base, amount: q.in, solAmount: q.out, mayhemMode: q.s.curve!.isMayhemMode, cashback: q.s.curve!.isCashbackCoin });
      const c = conn();
      const [bh, fee] = await Promise.all([c.getLatestBlockhash('confirmed'), priorityFee(c, [m])]);
      const tx = buildTx(publicKey, bh.blockhash, [...budget(250_000, fee), ...ixs]);
      if (!tx) throw new Error('The transaction is too large.');
      const sig = await sendAndConfirm(c, await signTransaction(tx), bh.lastValidBlockHeight);
      void refresh();
      return sig;
    } catch (e) { const msg = readable(e); setError(msg); throw new Error(msg); } finally { setBusy(false); }
  };

  return {
    state, busy, error, slippage: SLIPPAGE,
    quoteBuy: async (sol: string) => { const q = await price('buy', sol); return q ? textOf(q.out.toString(), 6) : null; },
    quoteSell: async (tokens: string) => { const q = await price('sell', tokens); return q ? textOf(q.out.toString(), 9) : null; },
    buy: (sol: string) => trade('buy', sol),
    sell: (tokens: string) => trade('sell', tokens),
  };
}
