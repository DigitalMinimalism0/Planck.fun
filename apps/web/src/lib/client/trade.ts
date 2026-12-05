'use client';
import { useCallback, useEffect, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { PublicKey, type AddressLookupTableAccount, type TransactionInstruction } from '@solana/web3.js';
import { getAssociatedTokenAddressSync, NATIVE_MINT } from '@solana/spl-token';
import { WSOL } from '../shared/pump';
import { conn } from './connection';
import { jupQuote, jupSwap, type JupQuote } from './jupiter';
import { budget, buildTx, loadAlt, priorityFee, readable, sendAndConfirm } from './tx';
import { rawOf, textOf } from './units';

export const SLIPPAGES = [1, 3, 10]; // percent
/** curve: straight on pump.fun's curve. market: through Jupiter, for graduated coins and for coins that are not paired with SOL. */
export interface TradeState { via: 'curve' | 'market' | 'none'; balance: string; sol: string | null }

async function load(mint: PublicKey, user: PublicKey | null) {
  const { OnlinePumpSdk, PUMP_SDK, bondingCurvePda } = await import('@pump-fun/pump-sdk');
  const c = conn();
  const mintInfo = await c.getAccountInfo(mint);
  if (!mintInfo) throw new Error('This mint does not exist.');
  const tokenProgram = mintInfo.owner, curveKey = bondingCurvePda(mint);
  const ata = user ? getAssociatedTokenAddressSync(mint, user, true, tokenProgram) : null;
  const [curveInfo, ataInfo, userInfo] = await c.getMultipleAccountsInfo([curveKey, ata ?? curveKey, user ?? curveKey]);
  const curve = curveInfo ? PUMP_SDK.decodeBondingCurve(curveInfo) : null;
  const inSol = !curve?.quoteMint || curve.quoteMint.equals(PublicKey.default) || curve.quoteMint.toBase58() === WSOL;
  const via: TradeState['via'] = !curve ? 'none' : curve.complete || curve.virtualTokenReserves.isZero() || !inSol ? 'market' : 'curve';
  return {
    on: new OnlinePumpSdk(c), curve, curveInfo, via, ataInfo: ata ? ataInfo : null, tokenProgram,
    balance: ata && ataInfo ? ataInfo.data.readBigUInt64LE(64) : 0n, lamports: user ? BigInt(userInfo?.lamports ?? 0) : null,
  };
}
type Loaded = Awaited<ReturnType<typeof load>>;

export function useTrade(mint: string) {
  const { publicKey, signTransaction } = useWallet();
  const [state, setState] = useState<TradeState | null>(null);
  const [slippage, setSlippage] = useState(3);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const s = await load(new PublicKey(mint), publicKey);
      setState({ via: s.via, balance: textOf(s.balance, 6), sol: s.lamports === null ? null : textOf(s.lamports, 9) });
    } catch { setState({ via: 'none', balance: '0', sol: null }); }
  }, [mint, publicKey]);
  useEffect(() => { void refresh(); }, [refresh]);

  const price = useCallback(async (side: 'buy' | 'sell', text: string) => {
    const raw = rawOf(text, side === 'buy' ? 9 : 6);
    if (!raw) return null;
    const s = await load(new PublicKey(mint), publicKey);
    if (!s.curve || s.via === 'none') return null;
    if (s.via === 'market') {
      const jup = await jupQuote({ input: side === 'buy' ? WSOL : mint, output: side === 'buy' ? mint : WSOL, amount: raw, slippageBps: slippage * 100 });
      if (!jup) throw new Error('No route was found for this trade yet. A very new coin can take a few minutes.');
      return { s, raw, out: BigInt(jup.outAmount), jup, curve: null };
    }
    const [{ getBuyTokenAmountFromSolAmount, getSellSolAmountFromTokenAmount }, { default: BN }] = await Promise.all([import('@pump-fun/pump-sdk'), import('bn.js')]);
    const [global, feeConfig] = await Promise.all([s.on.fetchGlobal(), s.on.fetchFeeConfig()]);
    const amount = new BN(raw.toString());
    const common = { global, feeConfig, mintSupply: s.curve.tokenTotalSupply, bondingCurve: s.curve, amount };
    const out = side === 'buy' ? getBuyTokenAmountFromSolAmount({ ...common, quoteMint: NATIVE_MINT }) : getSellSolAmountFromTokenAmount(common);
    return { s, raw, out: BigInt(out.toString()), jup: null as JupQuote | null, curve: { global, in: amount, out } };
  }, [mint, publicKey, slippage]);

  const trade = async (side: 'buy' | 'sell', text: string) => {
    setBusy(true); setError(null);
    try {
      if (!publicKey || !signTransaction) throw new Error('Connect a wallet first.');
      const q = await price(side, text);
      if (!q || q.out === 0n) throw new Error('Nothing to trade.');
      if (side === 'sell' && q.s.balance < q.raw) throw new Error('You do not hold that many tokens.');
      const c = conn(), m = new PublicKey(mint);
      let ixs: TransactionInstruction[], alts: AddressLookupTableAccount[] = [], units = 250_000;
      if (q.jup) {
        const sw = await jupSwap(q.jup, publicKey);
        ixs = sw.ixs; units = sw.units;
        alts = (await Promise.all(sw.tables.map((t) => loadAlt(c, t)))).flat();
      } else ixs = await onCurve(side, q.s, q.curve!, m, publicKey, slippage);
      const [bh, fee] = await Promise.all([c.getLatestBlockhash('confirmed'), priorityFee(c, [m])]);
      const tx = buildTx(publicKey, bh.blockhash, [...budget(units, fee), ...ixs], alts);
      if (!tx) throw new Error('The transaction is too large.');
      const sig = await sendAndConfirm(c, await signTransaction(tx), bh.lastValidBlockHeight);
      void refresh();
      return sig;
    } catch (e) { const msg = readable(e); setError(msg); throw new Error(msg); } finally { setBusy(false); }
  };

  return {
    state, busy, error, slippage, setSlippage,
    quoteBuy: async (sol: string) => { const q = await price('buy', sol); return q ? textOf(q.out, 6) : null; },
    quoteSell: async (tokens: string) => { const q = await price('sell', tokens); return q ? textOf(q.out, 9) : null; },
    buy: (sol: string) => trade('buy', sol),
    sell: (tokens: string) => trade('sell', tokens),
  };
}

type CurveQuote = { global: any; in: any; out: any };
async function onCurve(side: 'buy' | 'sell', s: Loaded, q: CurveQuote, mint: PublicKey, user: PublicKey, slippage: number) {
  const { PUMP_SDK } = await import('@pump-fun/pump-sdk');
  const base = { global: q.global, bondingCurveAccountInfo: s.curveInfo!, bondingCurve: s.curve!, mint, user, slippage, tokenProgram: s.tokenProgram };
  return side === 'buy'
    ? PUMP_SDK.buyInstructions({ ...base, associatedUserAccountInfo: s.ataInfo, amount: q.out, solAmount: q.in })
    : PUMP_SDK.sellInstructions({ ...base, amount: q.in, solAmount: q.out, mayhemMode: s.curve!.isMayhemMode, cashback: s.curve!.isCashbackCoin });
}
