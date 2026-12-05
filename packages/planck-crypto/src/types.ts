/**
 * Shared contract of @planck/crypto. The web app, the vectors and the Rust program
 * line up through this file. All hashes are SHA-256, n = 32. Pure functions unless noted.
 * Public keys and mints are always raw 32-byte arrays, so this package does not depend on web3.js.
 */
export type Bytes = Uint8Array;

/** SLH-DSA-SHA2-128s key pair. publicKey 32 B, secretKey 64 B, signature 7856 B. */
export interface SlhKeys { publicKey: Bytes; secretKey: Bytes }
/** Secrets of vault i: HKDF-SHA256(entropy, "planck.fun/v1", "hohlraum/sk|pub/" + u32be(i), 32). */
export interface VaultSecrets { index: number; sk: Bytes; pub: Bytes; vaultId: Bytes }

/** What IndexedDB stores. argon2id(password, salt16, m=64 MiB, t=3, p=1) -> AES-256-GCM. */
export interface SealedKey {
  v: 1; address: string; salt: string; iv: string; ct: string; // hex
  kdf: { name: 'argon2id'; m: number; t: number; p: number };
}

export interface EmitInput { creator: Bytes; mint: Bytes; name: string; symbol: string; image: string }

/** metadata.planck, as pinned on IPFS. */
export interface PlanckProof {
  v: 1; scheme: 'SLH-DSA-SHA2-128s';
  address: string; slhPk: string; registration: string; digest: string; sig: string;
}

/** A launch on a chain with 20-byte addresses. `factory` is the launchpad contract. */
export interface EvmLaunchInput { chainId: number; factory: Bytes; creator: Bytes; name: string; symbol: string; image: string }
/** Pinned before the launch. `salt` starts with a hash of the signature, and the token address is made from it. */
export interface EvmProof {
  v: 2; scheme: 'SLH-DSA-SHA2-128s';
  address: string; slhPk: string; digest: string; sig: string; salt: string; // hex without 0x
}

/** Registration document pinned on IPFS. */
export interface RegistrationDoc { v: 1; wallet: string; slhPk: string; statementHex: string; sig: string }

export interface WithdrawParams {
  programId: Bytes; vaultPda: Bytes; recipient: Bytes;
  mint: Bytes;            // 32 zero bytes for SOL
  amount: bigint; nextVaultId: Bytes;
}

/** One on-chain Buffer account, decoded. */
export interface ChainBuffer {
  address: string; payer: string;
  recipient: Bytes; mint: Bytes; amount: bigint; next: Bytes;
  written: number; sig: Bytes; // sig is always 2176 B; only the first `written` are meaningful
}
/** Second line of defence, kept in IndexedDB and written BEFORE a signature leaves the signer. */
export interface JournalEntry { vaultId: string; digest: string; recipient: string; mint: string; amount: string; next: string; at: number }

export type SigningDecision =
  | { kind: 'sign' }                       // nothing signed yet with this vault
  | { kind: 'resume'; buffer: ChainBuffer | null } // same parameters: deterministic, safe to rebuild
  | { kind: 'refuse'; reason: string; pending: Omit<JournalEntry, 'at' | 'vaultId'> };

/** Progress events from the worker. */
export type WorkerProgress =
  | { stage: 'slh-keygen' | 'slh-sign'; fraction: number }
  | { stage: 'wots-chain'; chain: number; of: 67 };
