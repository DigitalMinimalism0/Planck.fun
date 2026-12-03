/**
 * Client for the hohlraum program. No Anchor at runtime. The program id is always a parameter.
 * Discriminators are checked against ../idl/hohlraum.json in index.test.ts.
 */
import { PublicKey, SystemProgram, TransactionInstruction, type AccountMeta } from '@solana/web3.js';
import { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync } from '@solana/spl-token';

export const VAULT_SEED = 'hohlraum';
export const BUFFER_SEED = 'buffer';

/** Size of a Vault account, discriminator included. */
export const VAULT_SIZE = 74;
/** Size of a Buffer account, discriminator included. */
export const BUFFER_SIZE = 2368;
/** Bytes of a full signature: pub(32) + 67 x 32. */
export const SIG_SIZE = 2176;
/** Three chunks of this size cover SIG_SIZE, and each one fits in a 1232 byte transaction. */
export const CHUNK_SIZE = 726;
/** Seconds after `completedAt` before a payment may be skipped. */
export const SKIP_DELAY = 7 * 24 * 3600;
/** Compute unit limit for withdraw_sol, withdraw_token and skip. Measured: about 100k to 205k, see compute_report in the tests. */
export const WITHDRAW_COMPUTE_UNITS = 400_000;

export const DISCRIMINATORS = {
  open: [228, 220, 155, 71, 199, 189, 60, 45],
  init_buffer: [123, 211, 233, 210, 166, 139, 218, 60],
  write_chunk: [93, 141, 167, 15, 209, 133, 137, 51],
  withdraw_sol: [145, 131, 74, 136, 65, 137, 42, 38],
  withdraw_token: [136, 235, 181, 5, 101, 109, 57, 81],
  forward_sol: [204, 39, 200, 198, 174, 133, 198, 246],
  forward_token: [157, 83, 112, 33, 191, 50, 171, 37],
  skip: [154, 63, 181, 53, 19, 26, 117, 45],
  cancel_buffer: [144, 238, 213, 47, 20, 44, 201, 172],
} as const;

/** First 8 bytes of each account, for a memcmp filter at offset 0. */
export const VAULT_DISCRIMINATOR = new Uint8Array([211, 8, 232, 43, 2, 152, 117, 119]);
export const BUFFER_DISCRIMINATOR = new Uint8Array([115, 5, 212, 192, 85, 30, 46, 41]);

/** Byte offsets inside a Buffer account, discriminator included. */
export const BUFFER_OFFSETS = {
  vault: 8, payer: 40, recipient: 72, mint: 104, next: 136, amount: 168, completedAt: 176, written: 184, bump: 186, sig: 192,
} as const;

const utf8 = (s: string) => new TextEncoder().encode(s);

function bytes32(b: Uint8Array, name: string): Uint8Array {
  if (b.length !== 32) throw new Error(`${name} must be 32 bytes, got ${b.length}`);
  return b;
}

export function vaultPda(programId: PublicKey, vaultId: Uint8Array): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([utf8(VAULT_SEED), bytes32(vaultId, 'vaultId')], programId);
}

export function bufferPda(programId: PublicKey, vault: PublicKey, payer: PublicKey): [PublicKey, number] {
  return PublicKey.findProgramAddressSync([utf8(BUFFER_SEED), vault.toBytes(), payer.toBytes()], programId);
}

/** Associated token account of any owner, PDAs included. */
export function ata(mint: PublicKey, owner: PublicKey, tokenProgram: PublicKey = TOKEN_PROGRAM_ID): PublicKey {
  return getAssociatedTokenAddressSync(mint, owner, true, tokenProgram);
}

/** Filters for getProgramAccounts that find every buffer of a vault. */
export function buffersOfVaultFilters(vault: PublicKey) {
  return [
    { dataSize: BUFFER_SIZE },
    { memcmp: { offset: BUFFER_OFFSETS.vault, bytes: vault.toBase58() } },
  ];
}

// ---------------------------------------------------------------- instructions

const u16le = (n: number) => { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, n, true); return b; };
const u32le = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); return b; };
const u64le = (n: bigint) => {
  if (n < 0n || n > 0xffffffffffffffffn) throw new Error('amount does not fit in u64');
  const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, n, true); return b;
};

function build(programId: PublicKey, name: keyof typeof DISCRIMINATORS, keys: AccountMeta[], ...args: Uint8Array[]) {
  return new TransactionInstruction({
    programId, keys, data: Buffer.concat([Uint8Array.from(DISCRIMINATORS[name]), ...args]),
  });
}
const w = (pubkey: PublicKey, isSigner = false): AccountMeta => ({ pubkey, isSigner, isWritable: true });
const r = (pubkey: PublicKey, isSigner = false): AccountMeta => ({ pubkey, isSigner, isWritable: false });

/** Create the Vault account. Anyone may call it. Works on an address that already holds SOL. */
export function openIx(programId: PublicKey, a: { payer: PublicKey; vaultId: Uint8Array }): TransactionInstruction {
  const [vault] = vaultPda(programId, a.vaultId);
  return build(programId, 'open', [w(a.payer, true), w(vault), r(SystemProgram.programId)], a.vaultId);
}

export interface InitBufferArgs {
  payer: PublicKey; vault: PublicKey; recipient: PublicKey;
  /** null = SOL */
  mint: PublicKey | null;
  amount: bigint; nextVaultId: Uint8Array;
}
export function initBufferIx(programId: PublicKey, a: InitBufferArgs): TransactionInstruction {
  const [buffer] = bufferPda(programId, a.vault, a.payer);
  return build(programId, 'init_buffer',
    [w(a.payer, true), r(a.vault), w(buffer), r(SystemProgram.programId)],
    a.recipient.toBytes(), (a.mint ?? PublicKey.default).toBytes(), u64le(a.amount), bytes32(a.nextVaultId, 'nextVaultId'));
}

export function writeChunkIx(programId: PublicKey, a: { payer: PublicKey; vault: PublicKey; offset: number; bytes: Uint8Array }): TransactionInstruction {
  const [buffer] = bufferPda(programId, a.vault, a.payer);
  return build(programId, 'write_chunk', [r(a.payer, true), w(buffer)], u16le(a.offset), u32le(a.bytes.length), a.bytes);
}

/** The three write_chunk instructions for a full signature, one per transaction. `from` skips what is already on chain. */
export function writeSignatureIxs(programId: PublicKey, a: { payer: PublicKey; vault: PublicKey; sig: Uint8Array; from?: number }): TransactionInstruction[] {
  if (a.sig.length !== SIG_SIZE) throw new Error(`signature must be ${SIG_SIZE} bytes`);
  const out: TransactionInstruction[] = [];
  for (let offset = a.from ?? 0; offset < SIG_SIZE; offset += CHUNK_SIZE)
    out.push(writeChunkIx(programId, { payer: a.payer, vault: a.vault, offset, bytes: a.sig.subarray(offset, offset + CHUNK_SIZE) }));
  return out;
}

export interface WithdrawSolArgs {
  /** Signs and pays the fee. Can be anyone. */
  executor: PublicKey;
  vault: PublicKey;
  /** Wallet that opened the buffer. Gets its rent back. Does not sign. */
  payer: PublicKey;
  recipient: PublicKey; nextVaultId: Uint8Array;
}
export function withdrawSolIx(programId: PublicKey, a: WithdrawSolArgs): TransactionInstruction {
  return build(programId, 'withdraw_sol', [
    w(a.executor, true), w(a.vault), w(bufferPda(programId, a.vault, a.payer)[0]), w(a.payer),
    w(a.recipient), w(vaultPda(programId, a.nextVaultId)[0]),
  ]);
}

export interface WithdrawTokenArgs extends WithdrawSolArgs {
  mint: PublicKey;
  /** Owner of the mint account: TOKEN_PROGRAM_ID or TOKEN_2022_PROGRAM_ID. */
  tokenProgram: PublicKey;
  /** Extra accounts of a transfer hook, when the mint has one. */
  remainingAccounts?: AccountMeta[];
}
export function withdrawTokenIx(programId: PublicKey, a: WithdrawTokenArgs): TransactionInstruction {
  const [next] = vaultPda(programId, a.nextVaultId);
  return build(programId, 'withdraw_token', [
    w(a.executor, true), w(a.vault), w(bufferPda(programId, a.vault, a.payer)[0]), w(a.payer),
    r(a.recipient), w(next), r(a.mint),
    w(ata(a.mint, a.vault, a.tokenProgram)), w(ata(a.mint, a.recipient, a.tokenProgram)), w(ata(a.mint, next, a.tokenProgram)),
    r(a.tokenProgram), r(ASSOCIATED_TOKEN_PROGRAM_ID), r(SystemProgram.programId),
    ...(a.remainingAccounts ?? []),
  ]);
}

/**
 * Give up on a signed payment, SKIP_DELAY seconds after its buffer was completed. Anyone may call it.
 * Nobody is paid: the vault becomes a tombstone and its SOL moves to the next vault. Tokens follow with forwardTokenIx.
 */
export function skipIx(programId: PublicKey, a: { executor: PublicKey; vault: PublicKey; payer: PublicKey; nextVaultId: Uint8Array }): TransactionInstruction {
  return build(programId, 'skip', [
    w(a.executor, true), w(a.vault), w(bufferPda(programId, a.vault, a.payer)[0]), w(a.payer),
    w(vaultPda(programId, a.nextVaultId)[0]),
  ]);
}

/** Move SOL left in a tombstone to the next vault. Anyone may call it. */
export function forwardSolIx(programId: PublicKey, a: { executor: PublicKey; vault: PublicKey; nextVaultId: Uint8Array }): TransactionInstruction {
  return build(programId, 'forward_sol', [w(a.executor, true), w(a.vault), w(vaultPda(programId, a.nextVaultId)[0])]);
}

export interface ForwardTokenArgs {
  executor: PublicKey; vault: PublicKey; nextVaultId: Uint8Array;
  mint: PublicKey; tokenProgram: PublicKey; remainingAccounts?: AccountMeta[];
}
/** Move the full balance of a token left in a tombstone to the next vault. Anyone may call it. */
export function forwardTokenIx(programId: PublicKey, a: ForwardTokenArgs): TransactionInstruction {
  const [next] = vaultPda(programId, a.nextVaultId);
  return build(programId, 'forward_token', [
    w(a.executor, true), r(a.vault), r(next), r(a.mint),
    w(ata(a.mint, a.vault, a.tokenProgram)), w(ata(a.mint, next, a.tokenProgram)),
    r(a.tokenProgram), r(ASSOCIATED_TOKEN_PROGRAM_ID), r(SystemProgram.programId),
    ...(a.remainingAccounts ?? []),
  ]);
}

/** Close an unused buffer. Payer only, and only while nothing is written or once the vault is a tombstone. */
export function cancelBufferIx(programId: PublicKey, a: { payer: PublicKey; vault: PublicKey }): TransactionInstruction {
  return build(programId, 'cancel_buffer', [w(a.payer, true), r(a.vault), w(bufferPda(programId, a.vault, a.payer)[0])]);
}

// ---------------------------------------------------------------- accounts

export interface VaultAccount { vaultId: Uint8Array; state: 'active' | 'tombstone'; next: Uint8Array; bump: number }
export interface BufferAccount {
  vault: PublicKey; payer: PublicKey; recipient: PublicKey;
  /** null = SOL */
  mint: PublicKey | null;
  amount: bigint; next: Uint8Array;
  /** Unix seconds when the last byte was written. 0 = not complete. */
  completedAt: number;
  written: number; bump: number;
  /** Always 2176 bytes. Only the first `written` mean anything. */
  sig: Uint8Array;
}

const startsWith = (d: Uint8Array, p: Uint8Array) => p.every((v, i) => d[i] === v);

/** Returns null when the data is not a Vault (for example an address that only holds SOL). */
export function decodeVault(data: Uint8Array): VaultAccount | null {
  if (data.length < VAULT_SIZE || !startsWith(data, VAULT_DISCRIMINATOR)) return null;
  if (data[40] > 1) return null;
  return {
    vaultId: data.slice(8, 40), state: data[40] === 0 ? 'active' : 'tombstone', next: data.slice(41, 73), bump: data[73],
  };
}

/** Returns null when the data is not a Buffer. */
export function decodeBuffer(data: Uint8Array): BufferAccount | null {
  if (data.length !== BUFFER_SIZE || !startsWith(data, BUFFER_DISCRIMINATOR)) return null;
  const o = BUFFER_OFFSETS;
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const key = (at: number) => new PublicKey(data.slice(at, at + 32));
  const mint = key(o.mint);
  return {
    vault: key(o.vault), payer: key(o.payer), recipient: key(o.recipient),
    mint: mint.equals(PublicKey.default) ? null : mint,
    next: data.slice(o.next, o.next + 32), amount: dv.getBigUint64(o.amount, true),
    completedAt: Number(dv.getBigInt64(o.completedAt, true)),
    written: dv.getUint16(o.written, true), bump: data[o.bump], sig: data.slice(o.sig, o.sig + SIG_SIZE),
  };
}

/** Same shape as ChainBuffer in @planck/crypto. */
export function toChainBuffer(address: PublicKey, b: BufferAccount) {
  return {
    address: address.toBase58(), payer: b.payer.toBase58(), recipient: b.recipient.toBytes(),
    mint: (b.mint ?? PublicKey.default).toBytes(), amount: b.amount, next: b.next, written: b.written, sig: b.sig,
  };
}
