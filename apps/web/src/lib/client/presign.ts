'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Keypair, PublicKey } from '@solana/web3.js';
import { anySalt, emitDigest, fromHex, launchCommit, launchDigest, toHex } from '@planck/crypto';
import { CHAINS, isEvmChain, type ChainId } from '../chains';
import { flapMine } from '../evm/flap';
import { padFactory } from '../evm/proof';
import { post } from './api';
import { launchKey } from './launch-key';
import { usePlanckKey, usePlanckSecrets } from './planck-key';
import { useRegistration } from './registration';
import { draftWorker } from './worker';

export interface Draft { chain: ChainId; taxed: boolean; wallet: string | null; name: string; symbol: string; image: File | null }
export interface Signed { mint: Keypair; imageCid: string; sig: string; slhPk: string; registration: string; salt?: string }
export interface PresignState { stage: 'idle' | 'uploading' | 'signing' | 'ready' | 'failed'; fraction: number; error: string | null; slhPk: string | null; mint: string | null }

const IDLE: PresignState = { stage: 'idle', fraction: 0, error: null, slhPk: null, mint: null };
const WAIT = 600; // ms after the last key press

/** One upload per picked file, however often the name changes. */
const uploads = new WeakMap<File, Promise<{ cid: string; image: string }>>();
export function uploadOnce(f: File) {
  let p = uploads.get(f);
  if (!p) {
    const fd = new FormData();
    fd.append('image', f);
    p = post<{ cid: string; image: string }>('/api/emit/image', fd);
    p.catch(() => uploads.delete(f));
    uploads.set(f, p);
  }
  return p;
}

/**
 * Signs the coin in the background as soon as wallet, image, name and ticker are there, so that Launch does not have to wait.
 * A signature that is not used is simply thrown away; this kind of key may sign as often as it likes.
 */
export function usePresign(d: Draft) {
  const secrets = usePlanckSecrets(), reg = useRegistration(), k = usePlanckKey();
  const [state, set] = useState<PresignState>(IDLE);
  const run = useRef<{ key: string; p: Promise<Signed> } | null>(null);
  const held = useRef(0); // launches that wait for their signature. Nothing may interrupt them
  const live = useRef({ d, secrets, reg });
  live.current = { d, secrets, reg };
  const name = d.name.trim(), symbol = d.symbol.trim();
  const ready = !!(d.wallet && name && symbol && d.image);
  // Opening a vault key that is linked to this wallet starts a new signature, made with that key.
  const linkedCid = d.chain === 'solana' && k.status === 'unlocked' && reg.status === 'registered' && !reg.conflict ? reg.cid : null;
  const key = ready ? `${linkedCid ?? ''}|${d.chain}${d.chain === 'bsc' && d.taxed ? '+' : ''}\n${d.wallet}\n${name}\n${symbol}\n${d.image!.name}:${d.image!.size}:${d.image!.lastModified}` : '';

  const start = useCallback((k: string): Promise<Signed> => {
    if (run.current?.key === k) return run.current.p;
    if (run.current) { draftWorker().terminate(); run.current = null; }
    const { d: f, secrets: sec, reg: r } = live.current, image = f.image!, wallet = f.wallet!, nm = f.name.trim(), sy = f.symbol.trim();
    const mine = () => run.current?.key === k;
    const p = (async (): Promise<Signed> => {
      set({ ...IDLE, stage: 'uploading' });
      // A key that is already linked to this wallet signs, if it is open. Otherwise the browser's own key does.
      const vault = sec(), linked = k.startsWith('|') ? null : r.cid;
      const evmChain = isEvmChain(f.chain) ? f.chain : null;
      const [up, slh] = await Promise.all([uploadOnce(image), !evmChain && vault && linked ? Promise.resolve(vault.slh) : launchKey().then((x) => x.slh)]);
      const mint = Keypair.generate(), slhPk = toHex(slh.publicKey);
      if (mine()) set({ stage: 'signing', fraction: 0, error: null, slhPk, mint: evmChain ? null : mint.publicKey.toBase58() });
      const digest = evmChain
        ? launchDigest({ chainId: CHAINS[evmChain].evm, factory: fromHex(padFactory(evmChain).slice(2)), creator: fromHex(wallet.slice(2)), name: nm, symbol: sy, image: up.image })
        : emitDigest({ creator: new PublicKey(wallet).toBytes(), mint: mint.publicKey.toBytes(), name: nm, symbol: sy, image: up.image });
      const sig = await draftWorker().slhSign(digest, slh.secretKey, (x) => { if (mine() && 'fraction' in x) set((s) => (s.stage === 'signing' ? { ...s, fraction: x.fraction } : s)); });
      // On these chains the address of the coin is made from the signature. Flap also wants a certain ending, which takes some tries.
      let salt: string | undefined;
      if (evmChain) {
        const commit = launchCommit(slh.publicKey, digest, sig);
        salt = toHex(evmChain === 'bsc' ? (await draftWorker().mineSalt({ commit, ...flapMine(f.taxed) })).salt : anySalt(commit));
      }
      if (mine()) set((s) => ({ ...s, stage: 'ready', fraction: 1 }));
      return { mint, imageCid: up.cid, sig: toHex(sig), slhPk, registration: evmChain ? '' : linked ?? '', salt };
    })();
    run.current = { key: k, p };
    p.catch((e) => { if (mine()) { run.current = null; set({ ...IDLE, stage: 'failed', error: e instanceof Error ? e.message : String(e) }); } });
    return p;
  }, []);

  useEffect(() => {
    if (held.current) return;
    if (!key) { if (run.current) { draftWorker().terminate(); run.current = null; } set(IDLE); return; }
    if (run.current?.key === key) return;
    const t = setTimeout(() => { if (!held.current) void start(key).catch(() => {}); }, WAIT);
    return () => clearTimeout(t);
  }, [key, start]);
  useEffect(() => () => { if (run.current) { draftWorker().terminate(); run.current = null; } }, []);

  return {
    state,
    /** The finished signature, started now if it is not running yet. */
    get: useCallback(() => {
      if (!key) return Promise.reject(new Error('The coin is not complete yet.'));
      held.current++;
      return start(key).finally(() => { held.current--; });
    }, [key, start]),
    /** A mint address is used once. */
    reset: useCallback(() => { run.current = null; set(IDLE); }, []),
  };
}

export interface TrialState { stage: 'idle' | 'signing' | 'ready'; fraction: number; seconds: number; bytes: number }
const NO_TRIAL: TrialState = { stage: 'idle', fraction: 0, seconds: 0, bytes: 0 };
/**
 * For a visitor without a wallet: the browser signs what has been typed, so that signing is something to see.
 * It is a real SLH-DSA signature by this browser's key, over a trial text. No coin can use it, and nothing is sent.
 */
export function useTrialSign(on: boolean, name: string, symbol: string): TrialState {
  const [state, set] = useState<TrialState>(NO_TRIAL), nm = name.trim(), sy = symbol.trim();
  useEffect(() => {
    if (!on || !nm || !sy) { set(NO_TRIAL); return; }
    let live = true, busy = false;
    const t = setTimeout(() => {
      void (async () => {
        set({ ...NO_TRIAL, stage: 'signing' });
        const { slh } = await launchKey();
        const text = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`planck.fun/trial
${nm}
${sy}`)));
        if (!live) return;
        const from = performance.now(); busy = true;
        const sig = await draftWorker().slhSign(text, slh.secretKey, (x) => { if (live && 'fraction' in x) set((s) => (s.stage === 'signing' ? { ...s, fraction: x.fraction } : s)); });
        busy = false;
        if (live) set({ stage: 'ready', fraction: 1, seconds: (performance.now() - from) / 1000, bytes: sig.length });
      })().catch(() => { busy = false; if (live) set(NO_TRIAL); });
    }, WAIT);
    return () => { live = false; clearTimeout(t); if (busy) draftWorker().terminate(); };
  }, [on, nm, sy]);
  return state;
}
