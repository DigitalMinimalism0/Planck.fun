import { sha256 } from '@noble/hashes/sha2.js';
import { assertLen, concat, equal, u8 } from './bytes';
import { LEN, LEN1, N, SIG_LEN, W } from './constants';
import type { Bytes } from './types';

/*
 * WOTS one-time signatures, w = 16, SHA-256.
 *
 * wotsSign is a raw primitive. Signing two different digests with one key lets others forge, so the app
 * must go through signWithdraw in hohlraum.ts. index.ts does not export wotsSign.
 */

/** x advanced from step `from` up to (not including) step `to`: F(pub,i,j,x) = SHA256(pub ‖ u8 i ‖ u8 j ‖ x). */
function chain(pub: Bytes, i: number, from: number, to: number, x: Bytes): Bytes {
  const block = new Uint8Array(2 * N + 2);
  block.set(pub, 0);
  block[N] = i;
  let cur = x;
  for (let j = from; j < to; j++) {
    block[N + 1] = j;
    block.set(cur, N + 2);
    cur = sha256(block);
  }
  return cur;
}

function chainSecret(sk: Bytes, i: number): Bytes {
  return sha256(concat(sk, u8(i)));
}

export function wotsKeygen(sk: Bytes, pub: Bytes): { pk: Bytes[]; vaultId: Bytes } {
  assertLen(sk, N, 'sk');
  assertLen(pub, N, 'pub');
  const pk: Bytes[] = [];
  for (let i = 0; i < LEN; i++) pk.push(chain(pub, i, 0, W - 1, chainSecret(sk, i)));
  return { pk, vaultId: sha256(concat(pub, ...pk)) };
}

/** 64 digest digits (high nibble first), then the 3 checksum digits. */
export function wotsDigits(digest: Bytes): number[] {
  assertLen(digest, N, 'digest');
  const digits: number[] = [];
  let checksum = 0;
  for (const byte of digest) digits.push(byte >> 4, byte & 15);
  for (let k = 0; k < LEN1; k++) checksum += W - 1 - digits[k];
  digits.push((checksum >> 8) & 15, (checksum >> 4) & 15, checksum & 15);
  return digits;
}

/** The signature in 67 steps. Yields the index of each finished chain, never its value. */
export function* wotsSignSteps(sk: Bytes, pub: Bytes, digest: Bytes): Generator<number, Bytes, void> {
  assertLen(sk, N, 'sk');
  assertLen(pub, N, 'pub');
  const digits = wotsDigits(digest);
  const out = new Uint8Array(SIG_LEN);
  out.set(pub, 0);
  for (let i = 0; i < LEN; i++) {
    out.set(chain(pub, i, 0, digits[i], chainSecret(sk, i)), N * (i + 1));
    yield i;
  }
  return out;
}

export function wotsSign(sk: Bytes, pub: Bytes, digest: Bytes, onChain?: (chain: number, of: 67) => void): Bytes {
  const steps = wotsSignSteps(sk, pub, digest);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
    onChain?.(step.value, LEN);
  }
}

export function wotsRecoverVaultId(sig: Bytes, digest: Bytes): Bytes {
  assertLen(sig, SIG_LEN, 'sig');
  const digits = wotsDigits(digest);
  const pub = sig.slice(0, N);
  const pk: Bytes[] = [];
  for (let i = 0; i < LEN; i++) {
    pk.push(chain(pub, i, digits[i], W - 1, sig.slice(N * (i + 1), N * (i + 2))));
  }
  return sha256(concat(pub, ...pk));
}

export function wotsVerify(sig: Bytes, digest: Bytes, vaultId: Bytes): boolean {
  if (sig.length !== SIG_LEN || digest.length !== N || vaultId.length !== N) return false;
  return equal(wotsRecoverVaultId(sig, digest), vaultId);
}
