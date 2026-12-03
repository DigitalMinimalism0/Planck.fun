import { PublicKey, type VersionedTransactionResponse } from '@solana/web3.js';
import bs58 from 'bs58';

export const PUMP_PROGRAM = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
export const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
/** sha256("global:create_v2")[0..8], checked against the pump SDK IDL in the tests. */
const CREATE_V2 = Uint8Array.from([214, 144, 76, 236, 95, 139, 49, 180]);

export interface CreateV2 { mint: string; user: string; name: string; symbol: string; uri: string; creator: string }

/** Decodes the pump create_v2 instruction of a transaction, or null. Only top-level instructions count. */
export function findCreateV2(tx: VersionedTransactionResponse): CreateV2 | null {
  const msg = tx.transaction.message;
  const keys = msg.getAccountKeys({ accountKeysFromLookups: tx.meta?.loadedAddresses ?? undefined });
  for (const ix of msg.compiledInstructions) {
    if (keys.get(ix.programIdIndex)?.toBase58() !== PUMP_PROGRAM) continue;
    const d = ix.data;
    if (d.length < 8 || !CREATE_V2.every((b, i) => d[i] === b)) continue;
    try {
      const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
      let o = 8;
      const str = () => { const n = v.getUint32(o, true); o += 4; const s = new TextDecoder().decode(d.subarray(o, o + n)); if (o + n > d.length) throw new Error('short'); o += n; return s; };
      const name = str(), symbol = str(), uri = str();
      const creator = bs58.encode(d.subarray(o, o + 32));
      const at = (i: number) => keys.get(ix.accountKeyIndexes[i])!.toBase58();
      return { mint: at(0), user: at(5), name, symbol, uri, creator };
    } catch { return null; }
  }
  return null;
}

export function signersOf(tx: VersionedTransactionResponse): string[] {
  const m = tx.transaction.message;
  return m.staticAccountKeys.slice(0, m.header.numRequiredSignatures).map((k) => k.toBase58());
}

/** Texts of all top-level memo instructions. */
export function memosOf(tx: VersionedTransactionResponse): string[] {
  const msg = tx.transaction.message;
  const keys = msg.getAccountKeys({ accountKeysFromLookups: tx.meta?.loadedAddresses ?? undefined });
  return msg.compiledInstructions
    .filter((ix) => keys.get(ix.programIdIndex)?.toBase58() === MEMO_PROGRAM)
    .map((ix) => new TextDecoder().decode(ix.data));
}

/** Raw token amount an owner holds of a mint after the transaction. */
export function tokenAfter(tx: VersionedTransactionResponse, mint: string, owner: string): bigint {
  return (tx.meta?.postTokenBalances ?? [])
    .filter((b) => b.mint === mint && b.owner === owner)
    .reduce((s, b) => s + BigInt(b.uiTokenAmount.amount), 0n);
}
export const isPubkey = (s: string) => { try { return new PublicKey(s).toBase58() === s; } catch { return false; } };
