'use client';
import type { JournalEntry, SealedKey } from '@planck/crypto';

const open = () => new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open('planck.fun', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('keys'); r.result.createObjectStore('journal', { keyPath: 'vaultId' }); };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
async function run<T>(store: 'keys' | 'journal', mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((res, rej) => {
      // strict: the write is on disk before the transaction completes.
      const tx = db.transaction(store, mode, { durability: 'strict' });
      const rq = fn(tx.objectStore(store));
      tx.oncomplete = () => res(rq.result);
      tx.onerror = tx.onabort = () => rej(tx.error ?? new Error('Storage failed'));
    });
  } finally { db.close(); }
}
export const loadSealed = () => run<SealedKey | undefined>('keys', 'readonly', (s) => s.get('sealed'));
export const saveSealed = (k: SealedKey) => run('keys', 'readwrite', (s) => s.put(k, 'sealed'));
/** Made by the browser to sign coins. Separate from the vault key on purpose. */
export interface StoredLaunchKey { v: 1; iv: Uint8Array<ArrayBuffer>; key: CryptoKey; data: ArrayBuffer }
export const loadLaunchKey = () => run<StoredLaunchKey | undefined>('keys', 'readonly', (s) => s.get('launch'));
export const saveLaunchKey = (k: StoredLaunchKey) => run('keys', 'readwrite', (s) => s.put(k, 'launch'));
export const removeSealed = () => run('keys', 'readwrite', (s) => s.delete('sealed'));

export const readJournal = async (vaultId: string) => (await run<JournalEntry | undefined>('journal', 'readonly', (s) => s.get(vaultId))) ?? null;
/** Insert-if-absent in one transaction. Returns what is stored afterwards. The journal is never overwritten. */
export async function commitJournal(e: JournalEntry): Promise<JournalEntry> {
  const db = await open();
  try {
    return await new Promise((res, rej) => {
      const tx = db.transaction('journal', 'readwrite', { durability: 'strict' });
      const s = tx.objectStore('journal');
      let stored = e;
      const g = s.get(e.vaultId);
      g.onsuccess = () => { if (g.result) stored = g.result; else s.add(e); };
      tx.oncomplete = () => res(stored);
      tx.onerror = tx.onabort = () => rej(tx.error ?? new Error('Storage failed'));
    });
  } finally { db.close(); }
}
