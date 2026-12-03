'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { PublicKey, TransactionInstruction } from '@solana/web3.js';
import { registrationMemo, registrationStatement, toHex, type RegistrationDoc } from '@planck/crypto';
import { get, post, retry } from './api';
import { conn } from './connection';
import { usePlanckKey, usePlanckSecrets, type KeySecrets } from './planck-key';
import { budget, buildTx, priorityFee, sendAndConfirm } from './tx';
import { planckWorker } from './worker';
import { scanRegistration } from '../shared/registration-scan';
import { MEMO_PROGRAM } from '../shared/pump';

export interface RegistrationApi {
  status: 'unknown' | 'none' | 'registered';
  /** This wallet is bound to a different Planck key. The earliest memo wins, so it cannot be changed. */
  conflict: boolean; cid: string | null;
  register(): Promise<string>; refresh(): void;
  /** For the emit flow: the CID to use, plus the memo instruction that still has to be sent (null if none). */
  prepare(s: KeySecrets, wallet: PublicKey): Promise<{ cid: string; memoIx: TransactionInstruction | null }>;
  markRegistered(cid: string): void;
}
const C = createContext<RegistrationApi | null>(null);

export function RegistrationProvider({ children }: { children: ReactNode }) {
  const { publicKey, signTransaction } = useWallet();
  const { slhPk, status: keyStatus } = usePlanckKey();
  const secrets = usePlanckSecrets();
  const [found, setFound] = useState<{ slhPk: string; cid: string } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const wallet = publicKey?.toBase58() ?? null;

  const lookup = useCallback(async (): Promise<{ slhPk: string; cid: string } | null> => {
    if (!wallet) return null;
    const r = await get<{ identity: { slhPk: string; cid: string } | null }>(`/api/identity?wallet=${wallet}`).catch(() => ({ identity: null }));
    if (r.identity) return r.identity;
    // The index may be behind: ask the chain itself, and let the server index what is there.
    const scan = await scanRegistration(conn(), new PublicKey(wallet), undefined, 10);
    if (scan.first) void post('/api/identity/confirm', { wallet }).catch(() => {});
    return scan.first;
  }, [wallet]);

  const refresh = useCallback(() => {
    setLoaded(false); setFound(null);
    if (!wallet) return;
    let off = false;
    lookup().then((f) => { if (!off) { setFound(f); setLoaded(true); } }).catch(() => {});
    return () => { off = true; };
  }, [wallet, lookup]);
  useEffect(() => refresh(), [refresh]);

  const prepare = useCallback(async (s: KeySecrets, w: PublicKey) => {
    const pk = toHex(s.slh.publicKey);
    const existing = await lookup();
    if (existing) {
      if (existing.slhPk !== pk) throw new Error('This wallet is already bound to a different Planck key. Use that key, or another wallet.');
      return { cid: existing.cid, memoIx: null };
    }
    const statement = registrationStatement(w.toBytes(), s.slh.publicKey);
    const sig = await planckWorker().slhSign(statement, s.slh.secretKey);
    const doc: RegistrationDoc = { v: 1, wallet: w.toBase58(), slhPk: pk, statementHex: toHex(statement), sig: toHex(sig) };
    const { cid } = await post<{ cid: string }>('/api/identity/pin', doc);
    const memoIx = new TransactionInstruction({
      programId: new PublicKey(MEMO_PROGRAM), keys: [{ pubkey: w, isSigner: true, isWritable: false }], data: Buffer.from(registrationMemo(pk, cid), 'utf8'),
    });
    return { cid, memoIx };
  }, [lookup]);

  const markRegistered = useCallback((cid: string) => {
    const s = secrets();
    if (s) { setFound({ slhPk: toHex(s.slh.publicKey), cid }); setLoaded(true); }
    if (wallet) void retry(() => post('/api/identity/confirm', { wallet })).catch(() => {});
  }, [secrets, wallet]);

  const register = useCallback(async () => {
    const s = secrets();
    if (!s) throw new Error('Unlock your Planck key first.');
    if (!publicKey || !signTransaction) throw new Error('Connect a wallet first.');
    const { cid, memoIx } = await prepare(s, publicKey);
    if (memoIx) {
      const c = conn();
      const [bh, fee] = await Promise.all([c.getLatestBlockhash('confirmed'), priorityFee(c, [publicKey])]);
      const tx = await signTransaction(buildTx(publicKey, bh.blockhash, [...budget(60_000, fee), memoIx])!);
      await sendAndConfirm(c, tx, bh.lastValidBlockHeight);
    }
    markRegistered(cid);
    return cid;
  }, [secrets, publicKey, signTransaction, prepare, markRegistered]);

  const conflict = !!found && keyStatus === 'unlocked' && !!slhPk && found.slhPk !== slhPk;
  const api = useMemo<RegistrationApi>(() => ({
    status: !wallet || !loaded ? 'unknown' : found ? 'registered' : 'none',
    conflict, cid: found?.cid ?? null, register, refresh: () => { refresh(); }, prepare, markRegistered,
  }), [wallet, loaded, found, conflict, register, refresh, prepare, markRegistered]);
  return <C.Provider value={api}>{children}</C.Provider>;
}
export const useRegistration = () => { const c = useContext(C); if (!c) throw new Error('AppProviders is missing'); return c; };
