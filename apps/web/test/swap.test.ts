import { describe, expect, it } from 'vitest';
import { ComputeBudgetProgram, Keypair, PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js';
import { createAssociatedTokenAccountIdempotentInstruction, createCloseAccountInstruction, createSyncNativeInstruction, createTransferInstruction, getAssociatedTokenAddressSync, NATIVE_MINT } from '@solana/spl-token';
import { checkSwap } from '@/lib/client/jupiter';

const user = Keypair.generate().publicKey, thief = Keypair.generate().publicKey, mint = Keypair.generate().publicKey;
const wsol = getAssociatedTokenAddressSync(NATIVE_MINT, user, true), SOL = 500_000_000n;
const swap = (signers: PublicKey[] = [user]) => new TransactionInstruction({ programId: new PublicKey('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4'), keys: signers.map((pubkey) => ({ pubkey, isSigner: true, isWritable: true })), data: Buffer.from([1]) });
const wrap = (to: PublicKey, n: bigint) => SystemProgram.transfer({ fromPubkey: user, toPubkey: to, lamports: n });
const ata = (owner: PublicKey) => createAssociatedTokenAccountIdempotentInstruction(user, getAssociatedTokenAddressSync(mint, owner, true), owner, mint);
const ok = [ComputeBudgetProgram.setComputeUnitLimit({ units: 1 }), ata(user), wrap(wsol, SOL), createSyncNativeInstruction(wsol), swap(), createCloseAccountInstruction(wsol, user, user)];
const run = (ixs: TransactionInstruction[]) => () => checkSwap(ixs, user, SOL);

describe('a swap from Jupiter before it reaches the wallet', () => {
  it('lets a normal swap through', () => expect(run(ok)).not.toThrow());
  it('refuses SOL to somebody else', () => expect(run([...ok, wrap(thief, 1n)])).toThrow(/sends SOL elsewhere/));
  it('refuses more SOL than was agreed', () => expect(run([wrap(wsol, SOL + 1n), swap()])).toThrow(/sends SOL elsewhere/));
  it('refuses a token account for somebody else', () => expect(run([ata(thief), swap()])).toThrow(/somebody else/));
  it('refuses a token transfer', () => expect(run([...ok, createTransferInstruction(wsol, thief, user, 1n)])).toThrow(/moves tokens/));
  it('refuses to unwrap to somebody else', () => expect(run([swap(), createCloseAccountInstruction(wsol, thief, user)])).toThrow(/moves tokens/));
  it('refuses another signer', () => expect(run([swap([user, thief])])).toThrow(/another signature/));
  it('refuses an unknown program', () => expect(run([...ok, new TransactionInstruction({ programId: thief, keys: [], data: Buffer.alloc(0) })])).toThrow(/unknown program/));
  it('refuses no swap, and two', () => { expect(run([wrap(wsol, SOL)])).toThrow(/single swap/); expect(run([swap(), swap()])).toThrow(/single swap/); });
});
