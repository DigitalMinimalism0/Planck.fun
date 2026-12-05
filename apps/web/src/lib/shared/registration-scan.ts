import { PublicKey, type Connection } from '@solana/web3.js';
import { parseRegistrationMemo } from '@planck/crypto';
import { memosOf, signersOf } from './pump';

export interface RegistrationHit { slhPk: string; cid: string; signature: string; slot: number; blockTime: number | null }
export interface RegistrationScan { first: RegistrationHit | null; scanned: number; complete: boolean }

/**
 * Finds the EARLIEST registration memo of a wallet by walking its history. Solana lists newest first, so the whole
 * history has to be read. Anyone can mention a wallet in a memo transaction, so a memo only counts if the wallet signed it.
 */
export async function scanRegistration(conn: Connection, wallet: PublicKey, onProgress?: (n: number) => void, maxPages = 25): Promise<RegistrationScan> {
  const candidates: { signature: string; slot: number; blockTime: number | null }[] = [];
  let before: string | undefined, scanned = 0, complete = false;
  for (let p = 0; p < maxPages; p++) {
    const page = await conn.getSignaturesForAddress(wallet, { limit: 1000, before }, 'confirmed');
    scanned += page.length; onProgress?.(scanned);
    for (const s of page) if (!s.err && s.memo?.includes('planck:v1:key:')) candidates.push({ signature: s.signature, slot: s.slot, blockTime: s.blockTime ?? null });
    if (page.length < 1000) { complete = true; break; }
    before = page[page.length - 1].signature;
  }
  for (const c of candidates.reverse()) {
    const tx = await conn.getTransaction(c.signature, { maxSupportedTransactionVersion: 1, commitment: 'confirmed' });
    if (!tx || tx.meta?.err || !signersOf(tx).includes(wallet.toBase58())) continue;
    for (const m of memosOf(tx)) {
      const r = parseRegistrationMemo(m);
      if (r) return { first: { ...r, ...c }, scanned, complete };
    }
  }
  return { first: null, scanned, complete };
}
