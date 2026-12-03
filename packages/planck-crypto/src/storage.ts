import { argon2idAsync } from '@noble/hashes/argon2.js';
import { randomBytes } from '@noble/hashes/utils.js';
import { assertLen, fromHex, toHex, utf8 } from './bytes';
import { ARGON2, ENTROPY_LEN } from './constants';
import { BadSealedKey, WrongPassword } from './errors';
import { planckAddress, slhKeygen } from './key';
import type { Bytes, SealedKey } from './types';

const SALT_LEN = 16;
const IV_LEN = 12;
const TAG_LEN = 16;

type Buf = Uint8Array<ArrayBuffer>;

async function aesKey(password: string, salt: Bytes, usage: 'encrypt' | 'decrypt'): Promise<CryptoKey> {
  const raw = await argon2idAsync(utf8(password), salt, { m: ARGON2.m, t: ARGON2.t, p: ARGON2.p, dkLen: 32 });
  try {
    return await globalThis.crypto.subtle.importKey('raw', raw as Buf, 'AES-GCM', false, [usage]);
  } finally {
    raw.fill(0);
  }
}

/** Slow on purpose (argon2id). It also runs SLH keygen, because the address is bound into the ciphertext. */
export async function sealEntropy(entropy: Bytes, password: string): Promise<SealedKey> {
  assertLen(entropy, ENTROPY_LEN, 'entropy');
  if (password.length === 0) throw new RangeError('password: must not be empty');
  const secret = entropy.slice() as Buf;
  try {
    const keys = slhKeygen(secret);
    keys.secretKey.fill(0);
    const address = planckAddress(keys.publicKey);
    const salt = randomBytes(SALT_LEN);
    const iv = randomBytes(IV_LEN) as Buf;
    const key = await aesKey(password, salt, 'encrypt');
    const ct = await globalThis.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: utf8(address) as Buf }, key, secret,
    );
    return { v: 1, address, salt: toHex(salt), iv: toHex(iv), ct: toHex(new Uint8Array(ct)), kdf: { ...ARGON2 } };
  } finally {
    secret.fill(0);
  }
}

function hexField(value: unknown, length: number, name: string): Bytes {
  if (typeof value !== 'string' || value.length !== length * 2 || !/^[0-9a-f]+$/.test(value)) {
    throw new BadSealedKey(`${name} is not ${length} bytes of hex`);
  }
  return fromHex(value);
}

/**
 * Throws BadSealedKey if the record has an unexpected shape, WrongPassword if it does not open.
 * The KDF cost must be exactly the one this version writes. A changed record therefore cannot ask for
 * gigabytes of memory, and cannot lower the cost either.
 */
export async function openSealed(sealed: SealedKey, password: string): Promise<Bytes> {
  if (!sealed || sealed.v !== 1) throw new BadSealedKey('unknown version');
  const kdf = sealed.kdf;
  if (!kdf || kdf.name !== ARGON2.name || kdf.m !== ARGON2.m || kdf.t !== ARGON2.t || kdf.p !== ARGON2.p) {
    throw new BadSealedKey('unexpected KDF parameters');
  }
  const address = sealed.address;
  if (typeof address !== 'string' || !/^h1[1-9A-HJ-NP-Za-km-z]{20,28}$/.test(address)) throw new BadSealedKey('address');
  const salt = hexField(sealed.salt, SALT_LEN, 'salt');
  const iv = hexField(sealed.iv, IV_LEN, 'iv') as Buf;
  const ct = hexField(sealed.ct, ENTROPY_LEN + TAG_LEN, 'ct') as Buf;

  const key = await aesKey(password, salt, 'decrypt');
  let plain: ArrayBuffer;
  try {
    plain = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: utf8(address) as Buf }, key, ct);
  } catch {
    throw new WrongPassword();
  }
  return new Uint8Array(plain);
}
