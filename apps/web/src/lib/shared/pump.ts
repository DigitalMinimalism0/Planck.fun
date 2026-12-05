import { PublicKey, type VersionedTransactionResponse } from '@solana/web3.js';
import bs58 from 'bs58';

export const PUMP_PROGRAM = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
export const WSOL = 'So11111111111111111111111111111111111111112';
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

/** sha256("global:create")[0..8], the older instruction that other launch tools may still use. */
const CREATE_V1 = Uint8Array.from([24, 30, 200, 40, 5, 28, 7, 119]);
export interface Created { mint: string; name: string; symbol: string; uri: string; creator: string }

/** Every pump coin a transaction creates: old or new instruction, also when another program calls pump. */
export function findCreates(tx: VersionedTransactionResponse): Created[] {
  const msg = tx.transaction.message;
  const keys = msg.getAccountKeys({ accountKeysFromLookups: tx.meta?.loadedAddresses ?? undefined });
  const all = [
    ...msg.compiledInstructions.map((ix) => ({ program: ix.programIdIndex, accounts: ix.accountKeyIndexes, data: () => ix.data })),
    ...(tx.meta?.innerInstructions ?? []).flatMap((g) => g.instructions.map((ix) => ({ program: ix.programIdIndex, accounts: ix.accounts, data: () => bs58.decode(ix.data) }))),
  ];
  const out: Created[] = [];
  for (const ix of all) {
    if (keys.get(ix.program)?.toBase58() !== PUMP_PROGRAM) continue;
    try {
      const d = ix.data();
      if (![CREATE_V1, CREATE_V2].some((c) => c.every((b, i) => d[i] === b))) continue;
      const v = new DataView(d.buffer, d.byteOffset, d.byteLength);
      let o = 8;
      const str = () => { const n = v.getUint32(o, true); o += 4; if (o + n > d.length) throw new Error('short'); const s = new TextDecoder().decode(d.subarray(o, o + n)); o += n; return s; };
      const name = str(), symbol = str(), uri = str();
      if (o + 32 > d.length) throw new Error('short');
      out.push({ mint: keys.get(ix.accounts[0])!.toBase58(), name, symbol, uri, creator: bs58.encode(d.subarray(o, o + 32)) });
    } catch { /* not a readable create */ }
  }
  return out;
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
