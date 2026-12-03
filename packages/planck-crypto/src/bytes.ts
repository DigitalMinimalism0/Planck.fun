import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { U64_MAX } from './constants';
import type { Bytes } from './types';

const encoder = /* @__PURE__ */ new TextEncoder();

export function concat(...parts: Bytes[]): Bytes {
  let length = 0;
  for (const p of parts) length += p.length;
  const out = new Uint8Array(length);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function uint(n: number, max: number, name: string): void {
  if (!Number.isInteger(n) || n < 0 || n > max) throw new RangeError(`${name}: ${n} is out of range`);
}

export function u8(n: number): Bytes {
  uint(n, 0xff, 'u8');
  return Uint8Array.of(n);
}

export function u16be(n: number): Bytes {
  uint(n, 0xffff, 'u16be');
  return Uint8Array.of(n >>> 8, n & 0xff);
}

export function u32be(n: number): Bytes {
  uint(n, 0xffffffff, 'u32be');
  return Uint8Array.of(n >>> 24, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff);
}

export function u64le(n: bigint): Bytes {
  if (typeof n !== 'bigint' || n < 0n || n > U64_MAX) throw new RangeError('u64le: value is out of range');
  const out = new Uint8Array(8);
  for (let i = 0, v = n; i < 8; i++, v >>= 8n) out[i] = Number(v & 0xffn);
  return out;
}

export function toHex(b: Bytes): string {
  return bytesToHex(b);
}

export function fromHex(s: string): Bytes {
  return hexToBytes(s);
}

/**
 * UTF-8 bytes. A string with a lone surrogate is rejected: TextEncoder would silently turn it into
 * U+FFFD, so two different strings could give the same bytes and the same digest.
 */
export function utf8(s: string): Bytes {
  if (typeof s !== 'string') throw new TypeError('utf8: expected a string');
  if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s)) {
    throw new RangeError('utf8: the text contains a broken character');
  }
  return encoder.encode(s);
}

/** Compares without an early exit on the content. Lengths are not secret. */
export function equal(a: Bytes, b: Bytes): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function assertLen(b: Bytes, length: number, name: string): void {
  if (!(b instanceof Uint8Array)) throw new TypeError(`${name}: expected a Uint8Array`);
  if (b.length !== length) throw new RangeError(`${name}: expected ${length} bytes, got ${b.length}`);
}
