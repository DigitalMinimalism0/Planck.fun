import { readFileSync } from 'node:fs';
import { Keypair, PublicKey, SystemProgram, Transaction, type TransactionInstruction } from '@solana/web3.js';
import { TOKEN_2022_PROGRAM_ID } from '@solana/spl-token';
import { describe, expect, it } from 'vitest';
import * as c from './index.ts';

const idl = JSON.parse(readFileSync(new URL('../idl/hohlraum.json', import.meta.url), 'utf8'));
const program = new PublicKey(idl.address);
const me = Keypair.generate().publicKey;
const id = (n: number) => new Uint8Array(32).fill(n);
const [vault] = c.vaultPda(program, id(1));
const mint = Keypair.generate().publicKey;
const recipient = Keypair.generate().publicKey;
const token = { mint, tokenProgram: TOKEN_2022_PROGRAM_ID };

const instructions: Record<string, TransactionInstruction> = {
  open: c.openIx(program, { payer: me, vaultId: id(1) }),
  init_buffer: c.initBufferIx(program, { payer: me, vault, recipient, mint, amount: 5n, nextVaultId: id(2) }),
  write_chunk: c.writeChunkIx(program, { payer: me, vault, offset: 0, bytes: new Uint8Array(c.CHUNK_SIZE) }),
  withdraw_sol: c.withdrawSolIx(program, { executor: me, vault, payer: me, recipient, nextVaultId: id(2) }),
  withdraw_token: c.withdrawTokenIx(program, { executor: me, vault, payer: me, recipient, nextVaultId: id(2), ...token }),
  skip: c.skipIx(program, { executor: me, vault, payer: me, nextVaultId: id(2) }),
  forward_sol: c.forwardSolIx(program, { executor: me, vault, nextVaultId: id(2) }),
  forward_token: c.forwardTokenIx(program, { executor: me, vault, nextVaultId: id(2), ...token }),
  cancel_buffer: c.cancelBufferIx(program, { payer: me, vault }),
};

describe('the client matches the IDL', () => {
  it('has every instruction', () => {
    expect(Object.keys(instructions).sort()).toEqual(idl.instructions.map((i: any) => i.name).sort());
    expect(Object.keys(c.DISCRIMINATORS).sort()).toEqual(Object.keys(instructions).sort());
  });
  it.each(idl.instructions as any[])('$name', (spec) => {
    const ix = instructions[spec.name];
    expect([...ix.data.subarray(0, 8)]).toEqual(spec.discriminator);
    expect(ix.keys.map((k) => [k.isSigner, k.isWritable])).toEqual(
      spec.accounts.map((a: any) => [!!a.signer, !!a.writable]));
    spec.accounts.forEach((a: any, n: number) => {
      if (a.address) expect(ix.keys[n].pubkey.toBase58(), a.name).toBe(a.address);
    });
  });
  it('account discriminators and constants', () => {
    const d = (n: string) => idl.accounts.find((a: any) => a.name === n).discriminator;
    expect([...c.VAULT_DISCRIMINATOR]).toEqual(d('Vault'));
    expect([...c.BUFFER_DISCRIMINATOR]).toEqual(d('Buffer'));
    const constant = (n: string) => idl.constants.find((x: any) => x.name === n).value;
    expect(Number(constant('SKIP_DELAY'))).toBe(c.SKIP_DELAY);
    expect(JSON.parse(constant('VAULT_SEED'))).toEqual([...new TextEncoder().encode(c.VAULT_SEED)]);
    expect(JSON.parse(constant('BUFFER_SEED'))).toEqual([...new TextEncoder().encode(c.BUFFER_SEED)]);
  });
  it('buffer offsets and size', () => {
    const size = (t: any): number => typeof t === 'object'
      ? size(t.array[0]) * t.array[1] : ({ pubkey: 32, u8: 1, u16: 2, u64: 8, i64: 8 } as any)[t];
    let at = 8;
    const offsets: Record<string, number> = {};
    for (const f of idl.types.find((t: any) => t.name === 'Buffer').type.fields) {
      offsets[f.name] = at;
      at += size(f.type);
    }
    const { _pad, completed_at, ...rest } = offsets;
    expect({ ...rest, completedAt: completed_at }).toEqual(c.BUFFER_OFFSETS);
    expect(at).toBe(c.BUFFER_SIZE);
  });
});

describe('accounts', () => {
  it('decodes a vault', () => {
    const d = new Uint8Array(c.VAULT_SIZE);
    d.set(c.VAULT_DISCRIMINATOR); d.set(id(1), 8); d[40] = 1; d.set(id(2), 41); d[73] = 254;
    expect(c.decodeVault(d)).toEqual({ vaultId: id(1), state: 'tombstone', next: id(2), bump: 254 });
    expect(c.decodeVault(new Uint8Array(0))).toBeNull();
    expect(c.decodeVault(new Uint8Array(c.VAULT_SIZE))).toBeNull();
  });
  it('decodes a buffer, also from a Node Buffer that is a view', () => {
    const d = Buffer.alloc(c.BUFFER_SIZE + 3).subarray(3), o = c.BUFFER_OFFSETS;
    d.set(c.BUFFER_DISCRIMINATOR); d.set(vault.toBytes(), o.vault); d.set(me.toBytes(), o.payer);
    d.set(recipient.toBytes(), o.recipient); d.set(id(2), o.next);
    d.writeBigUInt64LE(2n ** 64n - 1n, o.amount); d.writeBigInt64LE(1790000000n, o.completedAt);
    d.writeUInt16LE(2176, o.written); d[o.bump] = 253; d[o.sig] = 9; d[c.BUFFER_SIZE - 1] = 8;
    const b = c.decodeBuffer(d)!;
    expect(b).toMatchObject({ mint: null, amount: 2n ** 64n - 1n, completedAt: 1790000000, written: 2176, bump: 253 });
    expect(b.vault.equals(vault) && b.payer.equals(me) && b.recipient.equals(recipient)).toBe(true);
    expect([b.sig.length, b.sig[0], b.sig[2175]]).toEqual([2176, 9, 8]);
    expect(c.toChainBuffer(vault, b)).toMatchObject({ address: vault.toBase58(), mint: SystemProgram.programId.toBytes(), written: 2176 });
    expect(c.decodeBuffer(new Uint8Array(c.BUFFER_SIZE))).toBeNull();
  });
});

describe('writing a signature', () => {
  it('takes three transactions that fit in 1232 bytes', () => {
    const sig = Uint8Array.from({ length: c.SIG_SIZE }, (_, i) => i % 251);
    const ixs = c.writeSignatureIxs(program, { payer: me, vault, sig });
    expect(ixs.length).toBe(3);
    expect(Buffer.concat(ixs.map((i) => i.data.subarray(14))).equals(Buffer.from(sig))).toBe(true);
    const tx = new Transaction({ feePayer: me, recentBlockhash: PublicKey.default.toBase58() }).add(instructions.init_buffer, ixs[0]);
    expect(tx.serialize({ requireAllSignatures: false, verifySignatures: false }).length).toBeLessThanOrEqual(1232);
  });
  it('resumes from any offset', () => {
    const sig = new Uint8Array(c.SIG_SIZE);
    expect(c.writeSignatureIxs(program, { payer: me, vault, sig, from: 1452 }).length).toBe(1);
    expect(c.writeSignatureIxs(program, { payer: me, vault, sig, from: c.SIG_SIZE }).length).toBe(0);
  });
});
