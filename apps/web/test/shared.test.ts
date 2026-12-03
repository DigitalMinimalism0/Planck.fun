import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { Keypair, PublicKey, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import { cidOf } from '@/lib/config';
import { rawOf, textOf } from '@/lib/client/units';
import { findCreateV2, PUMP_PROGRAM } from '@/lib/shared/pump';
import { scanRegistration } from '@/lib/shared/registration-scan';
import { registrationMemo } from '@planck/crypto';

const P = createRequire(import.meta.url)('@pump-fun/pump-sdk');
const wrap = (tx: VersionedTransaction, err: unknown = null) => ({ slot: 5, blockTime: 1, transaction: { message: tx.message, signatures: ['x'] }, meta: { err, loadedAddresses: { writable: [], readonly: [] } } }) as any;
const CID = 'bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy';

describe('amounts', () => {
  it('parses exactly and refuses everything else', () => {
    expect(rawOf('0.1', 9)).toBe(100_000_000n);
    expect(rawOf('1,5', 9)).toBe(1_500_000_000n);
    expect(rawOf('.000000001', 9)).toBe(1n);
    expect(rawOf('123456789.123456', 6)).toBe(123456789123456n);
    for (const bad of ['-1', '1e9', '0x1', '1.0000000001', 'abc', '1.2.3', '.']) expect(rawOf(bad, 9)).toBeNull();
    for (const x of [0n, 1n, 999_999n, 10n ** 18n]) expect(rawOf(textOf(x, 6), 6)).toBe(x);
  });
});

describe('cidOf', () => {
  it('accepts IPFS forms only', () => {
    for (const u of [CID, `ipfs://${CID}`, `https://ipfs.io/ipfs/${CID}`]) expect(cidOf(u)).toBe(CID);
    for (const u of ['https://evil.example/x', `javascript:alert(1)//ipfs/${CID}x/..`, '', 'ipfs://short', `ipfs://${CID}/../x`]) expect(cidOf(u)).toBeNull();
  });
});

describe('findCreateV2', () => {
  it('decodes what the pump SDK builds', async () => {
    const mint = Keypair.generate().publicKey, user = Keypair.generate().publicKey;
    const ix = await P.PUMP_SDK.createV2Instruction({ mint, name: 'Wärme', symbol: 'ħ', uri: `https://ipfs.io/ipfs/${CID}`, creator: user, user, mayhemMode: false });
    expect(P.PUMP_PROGRAM_ID.toBase58()).toBe(PUMP_PROGRAM);
    const idl = P.pumpIdl ?? (P.default && P.default.pumpIdl);
    const disc = idl?.instructions?.find((i: any) => i.name === 'create_v2')?.discriminator;
    if (disc) expect([...ix.data.subarray(0, 8)]).toEqual(disc);
    const tx = new VersionedTransaction(new TransactionMessage({ payerKey: user, recentBlockhash: PublicKey.default.toBase58(), instructions: [ix] }).compileToV0Message());
    expect(findCreateV2(wrap(tx))).toEqual({ mint: mint.toBase58(), user: user.toBase58(), name: 'Wärme', symbol: 'ħ', uri: `https://ipfs.io/ipfs/${CID}`, creator: user.toBase58() });
  });
});

describe('scanRegistration', () => {
  const memoTx = (payer: PublicKey, memo: string, mention: PublicKey[] = []) => new VersionedTransaction(new TransactionMessage({
    payerKey: payer, recentBlockhash: PublicKey.default.toBase58(),
    instructions: [{ programId: new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr'), keys: mention.map((pubkey) => ({ pubkey, isSigner: false, isWritable: false })), data: Buffer.from(memo) } as any],
  }).compileToV0Message());
  const pk = (c: string) => c.repeat(64);

  it('takes the earliest memo the wallet signed, and ignores memos by others', async () => {
    const wallet = Keypair.generate().publicKey, stranger = Keypair.generate().publicKey;
    const history: Record<string, any> = {
      spoof: wrap(memoTx(stranger, registrationMemo(pk('a'), CID), [wallet])), // oldest, but not signed by the wallet
      real: wrap(memoTx(wallet, registrationMemo(pk('b'), CID))),
      later: wrap(memoTx(wallet, registrationMemo(pk('c'), CID))),
    };
    const conn = {
      getSignaturesForAddress: async () => ['later', 'real', 'spoof'].map((signature, i) => ({ signature, slot: 10 - i, err: null, memo: '[1] planck:v1:key:x', blockTime: 1 })),
      getTransaction: async (s: string) => history[s],
    } as any;
    const r = await scanRegistration(conn, wallet);
    expect(r.complete).toBe(true);
    expect(r.first?.signature).toBe('real');
    expect(r.first?.slhPk).toBe(pk('b'));
  });
  it('says so when the history is too long to read', async () => {
    const full = Array.from({ length: 1000 }, (_, i) => ({ signature: `s${i}`, slot: 1, err: null, memo: null }));
    const r = await scanRegistration({ getSignaturesForAddress: async () => full } as any, Keypair.generate().publicKey, undefined, 2);
    expect(r).toEqual({ first: null, scanned: 2000, complete: false });
  });
});
