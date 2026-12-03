'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Bytes, SealedKey, SlhKeys } from '@planck/crypto';
import { loadSealed, removeSealed, saveSealed } from './idb';
import { planckWorker } from './worker';

export type KeyStatus = 'loading' | 'none' | 'locked' | 'unlocked';
export interface PlanckKeyApi {
  status: KeyStatus; address: string | null; slhPk: string | null;
  create(): { phrase: string };
  confirm(phrase: string, password: string): Promise<void>;
  importPhrase(phrase: string, password: string): Promise<void>;
  unlock(password: string): Promise<void>;
  lock(): void;
  forget(): Promise<void>;
}
/** For the data layer only. Components use usePlanckKey. */
export interface KeySecrets { entropy: Bytes; slh: SlhKeys }
interface Ctx extends PlanckKeyApi { secrets(): KeySecrets | null }

const C = createContext<Ctx | null>(null);
const core = () => import('@planck/crypto');
let cryptoMod: typeof import('@planck/crypto') | null = null;

export function PlanckKeyProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<KeyStatus>('loading');
  const [address, setAddress] = useState<string | null>(null);
  const [slhPk, setPk] = useState<string | null>(null);
  const sealed = useRef<SealedKey | null>(null);
  const secrets = useRef<KeySecrets | null>(null);

  useEffect(() => {
    let off = false;
    void core().then((m) => { cryptoMod = m; });
    loadSealed().then((k) => {
      if (off) return;
      sealed.current = k ?? null; setAddress(k?.address ?? null); setStatus(k ? 'locked' : 'none');
    }).catch(() => { if (!off) setStatus('none'); });
    return () => { off = true; };
  }, []);

  const install = useCallback(async (entropy: Bytes) => {
    const m = await core();
    const slh = await planckWorker().slhKeygen(entropy);
    secrets.current = { entropy, slh };
    setPk(m.toHex(slh.publicKey)); setAddress(m.planckAddress(slh.publicKey)); setStatus('unlocked');
  }, []);

  const store = useCallback(async (phrase: string, password: string) => {
    if (password.length < 10) throw new Error('Use a password of at least 10 characters.');
    const m = await core();
    const entropy = m.phraseToEntropy(phrase);
    if (sealed.current) {
      // Never silently replace a stored key with another one.
      const slh = m.slhKeygen(entropy);
      if (m.planckAddress(slh.publicKey) !== sealed.current.address) throw new Error('This browser already holds a different constant. Forget it first, after checking that you have its phrase.');
    }
    const k = await planckWorker().sealEntropy(entropy, password);
    await saveSealed(k);
    sealed.current = k;
    // Ask the browser not to evict the key and the journal when space runs low.
    void navigator.storage?.persist?.().catch(() => {});
    await install(entropy);
  }, [install]);

  const api = useMemo<Ctx>(() => ({
    status, address, slhPk,
    create() {
      if (!cryptoMod) throw new Error('Still loading. Try again in a second.');
      const entropy = cryptoMod.generateEntropy();
      return { phrase: cryptoMod.entropyToPhrase(entropy) };
    },
    confirm: store, importPhrase: store,
    async unlock(password) {
      if (!sealed.current) throw new Error('There is no key in this browser.');
      await install(await planckWorker().openSealed(sealed.current, password));
    },
    lock() {
      if (secrets.current) { secrets.current.entropy.fill(0); secrets.current.slh.secretKey.fill(0); secrets.current = null; }
      setStatus(sealed.current ? 'locked' : 'none');
    },
    async forget() {
      await removeSealed(); // the journal stays on purpose: it must outlive the key
      if (secrets.current) secrets.current.entropy.fill(0);
      secrets.current = null; sealed.current = null;
      setAddress(null); setPk(null); setStatus('none');
    },
    secrets: () => secrets.current,
  }), [status, address, slhPk, store, install]);

  return <C.Provider value={api}>{children}</C.Provider>;
}

const use = () => { const c = useContext(C); if (!c) throw new Error('AppProviders is missing'); return c; };
export const usePlanckKey = (): PlanckKeyApi => use();
export const usePlanckSecrets = () => use().secrets;
