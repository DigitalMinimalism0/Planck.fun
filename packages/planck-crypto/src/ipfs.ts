import { sha256 } from '@noble/hashes/sha2.js';
import { base32nopad } from '@scure/base';
import { concat, equal } from './bytes';
import type { Bytes } from './types';

/** CIDv1, raw codec (0x55), sha2-256 (0x12), 32 bytes (0x20). */
const PREFIX = Uint8Array.of(0x01, 0x55, 0x12, 0x20);

export function cidV1Raw(bytes: Bytes): string {
  return 'b' + base32nopad.encode(concat(PREFIX, sha256(bytes))).toLowerCase();
}

/** true or false for a raw sha2-256 CID. null when the CID is of another kind and cannot be checked from the bytes. */
export function verifyRawCid(cid: string, bytes: Bytes): boolean | null {
  if (typeof cid !== 'string' || !/^b[a-z2-7]+$/.test(cid)) return null;
  let raw: Bytes;
  try {
    raw = base32nopad.decode(cid.slice(1).toUpperCase());
  } catch {
    return null;
  }
  if (raw.length !== 36 || !equal(raw.slice(0, 4), PREFIX)) return null;
  return equal(raw.slice(4), sha256(bytes));
}
