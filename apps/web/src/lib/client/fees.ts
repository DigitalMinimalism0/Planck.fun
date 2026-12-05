'use client';
import { useCallback, useEffect, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { PublicKey, type TransactionInstruction, type VersionedTransaction } from '@solana/web3.js';
import type { QuotePair } from '../types';
import { WSOL } from '../shared/pump';
import { conn } from './connection';
import { findPair, loadPairs } from './pairs';
import { budget, buildTx, priorityFee, readable, sendAndConfirm } from './tx';
import { textOf } from './units';

export interface Fee { pair: QuotePair; amount: string; raw: bigint; program: string }

/** What pump.fun holds for the creator, in every pair. It is the creator's money; this site never touches it. */
export function useFees(extraQuotes: string[]) {
  const { publicKey, signAllTransactions } = useWallet();
  const [fees, setFees] = useState<Fee[] | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const extra = [...new Set(extraQuotes)].sort().join(',');

  const refresh = useCallback(async () => {
    setFees(null); setError(null);
    if (!publicKey) return;
    try {
      const { OnlinePumpSdk } = await import('@pump-fun/pump-sdk');
      const more = extra ? extra.split(',').map((m) => new PublicKey(m)) : [];
      const [list, pairs] = await Promise.all([new OnlinePumpSdk(conn()).getCreatorVaultQuoteBalances(publicKey, more), loadPairs().catch(() => [] as QuotePair[])]);
      const out: Fee[] = [];
      for (const b of list) {
        const raw = BigInt(b.total.toString()), mint = b.mint.toBase58();
        if (raw <= 0n) continue;
        const pair = pairs.find((p) => p.mint === mint) ?? (await findPair(mint).catch(() => null));
        if (pair) out.push({ pair, raw, amount: textOf(raw, pair.decimals), program: b.quoteTokenProgram.toBase58() });
      }
      setFees(out.sort((a, b) => Number(b.pair.mint === WSOL) - Number(a.pair.mint === WSOL)));
    } catch (e) { setError(readable(e)); setFees([]); }
  }, [publicKey, extra]);
  useEffect(() => { void refresh(); }, [refresh]);

  const claim = async () => {
    if (!publicKey || !signAllTransactions || !fees?.length) return;
    setBusy(true); setError(null);
    try {
      const { OnlinePumpSdk, PUMP_PROGRAM_ID } = await import('@pump-fun/pump-sdk');
      const c = conn(), on = new OnlinePumpSdk(c);
      const groups: TransactionInstruction[][] = [];
      for (const f of fees) groups.push(await on.collectCoinCreatorFeeV2Instructions(publicKey, new PublicKey(f.pair.mint), new PublicKey(f.program), publicKey));
      const [bh, price] = await Promise.all([c.getLatestBlockhash('confirmed'), priorityFee(c, [PUMP_PROGRAM_ID])]);
      const mk = (ixs: TransactionInstruction[]) => buildTx(publicKey, bh.blockhash, [...budget(Math.min(1_000_000, 120_000 * Math.max(2, ixs.length)), price), ...ixs]);
      const txs: VersionedTransaction[] = [];
      let now: TransactionInstruction[] = [];
      for (const g of groups) {
        if (now.length && !mk([...now, ...g])) { txs.push(mk(now)!); now = []; }
        now.push(...g);
      }
      const last = now.length ? mk(now) : null;
      if (last) txs.push(last);
      if (!txs.length) throw new Error('There is nothing to claim.');
      for (const t of await signAllTransactions(txs)) await sendAndConfirm(c, t, bh.lastValidBlockHeight);
      await refresh();
    } catch (e) { setError(readable(e)); } finally { setBusy(false); }
  };
  return { fees, busy, error, claim, refresh };
}
