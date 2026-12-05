import { sha256 } from '@noble/hashes/sha2.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { assertLen, concat, equal, fromHex, toHex, u32be, utf8 } from './bytes';
import { DOMAIN_COMMIT, DOMAIN_LAUNCH, N, SLH_PK_LEN, SLH_SIG_LEN } from './constants';
import { sized, slhVerify } from './emit';
import { planckAddress } from './key';
import type { Bytes, EvmLaunchInput, EvmProof } from './types';

/**
 * Launches on chains with 20-byte addresses. The token address is made from a salt (CREATE2), and the salt starts with a
 * hash of the quantum signature. So the address of the coin itself says which signature belongs to it. That is why the
 * signed digest does not contain the token address: the address comes after the signature.
 */
export const ADDR_LEN = 20;
export const COMMIT_LEN = 24;

export function launchDigest(i: EvmLaunchInput): Bytes {
  assertLen(i.factory, ADDR_LEN, 'factory');
  assertLen(i.creator, ADDR_LEN, 'creator');
  return sha256(concat(utf8(DOMAIN_LAUNCH), u32be(i.chainId), i.factory, i.creator, sized(i.name, 'name'), sized(i.symbol, 'symbol'), sized(i.image, 'image')));
}

/** The first 24 bytes of the salt. */
export function launchCommit(pk: Bytes, digest: Bytes, sig: Bytes): Bytes {
  assertLen(pk, SLH_PK_LEN, 'slhPk');
  assertLen(digest, N, 'digest');
  assertLen(sig, SLH_SIG_LEN, 'sig');
  return sha256(concat(utf8(DOMAIN_COMMIT), pk, digest, sig)).slice(0, COMMIT_LEN);
}

export function create2(deployer: Bytes, salt: Bytes, initCodeHash: Bytes): Bytes {
  assertLen(deployer, ADDR_LEN, 'deployer');
  assertLen(salt, N, 'salt');
  assertLen(initCodeHash, N, 'initCodeHash');
  return keccak_256(concat(Uint8Array.of(0xff), deployer, salt, initCodeHash)).slice(12);
}

/** Creation code of a minimal proxy (EIP-1167) that points at `impl`. */
export function cloneCodeHash(impl: Bytes): Bytes {
  assertLen(impl, ADDR_LEN, 'impl');
  return keccak_256(concat(fromHex('3d602d80600a3d3981f3363d3d373d3d3d363d73'), impl, fromHex('5af43d82803e903d91602b57fd5bf3')));
}

/** commit (24) + counter (8). Counts up from a random start until the address ends with `suffix` (hex). */
export function mineSalt(o: { commit: Bytes; deployer: Bytes; initCodeHash: Bytes; suffix: string; start?: bigint; max?: number }): { salt: Bytes; address: Bytes; tries: number } {
  assertLen(o.commit, COMMIT_LEN, 'commit');
  if (!/^[0-9a-f]{0,8}$/.test(o.suffix)) throw new RangeError('suffix: up to 8 hex digits');
  const buf = concat(Uint8Array.of(0xff), o.deployer, o.commit, new Uint8Array(8), o.initCodeHash);
  const view = new DataView(buf.buffer), at = 1 + ADDR_LEN + COMMIT_LEN, want = o.suffix ? parseInt(o.suffix, 16) : 0, mask = o.suffix.length === 8 ? 0xffffffff : (1 << (4 * o.suffix.length)) - 1;
  let n = o.start ?? randomU64();
  for (let tries = 1; tries <= (o.max ?? 20_000_000); tries++) {
    view.setBigUint64(at, n);
    const h = keccak_256(buf), tail = ((h[28] << 24) | (h[29] << 16) | (h[30] << 8) | h[31]) >>> 0;
    if (((tail & mask) >>> 0) === (want >>> 0)) return { salt: buf.slice(1 + ADDR_LEN, 1 + ADDR_LEN + N), address: h.slice(12), tries };
    n = (n + 1n) & 0xffffffffffffffffn;
  }
  throw new Error('No matching address was found.');
}

/** A salt for launchpads that do not ask for a special ending. */
export const anySalt = (commit: Bytes): Bytes => { assertLen(commit, COMMIT_LEN, 'commit'); const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, randomU64()); return concat(commit, b); };

function randomU64(): bigint {
  return new DataView(globalThis.crypto.getRandomValues(new Uint8Array(8)).buffer).getBigUint64(0);
}

export interface EvmCheck { name: 'format' | 'address' | 'digest' | 'signature' | 'salt'; ok: boolean; detail: string }

/** Checks a proof against what is on chain. The caller still has to show that the token was made from `proof.salt`. */
export function verifyEvmProof(proof: EvmProof, input: EvmLaunchInput): { ok: boolean; checks: EvmCheck[] } {
  const p = (proof ?? {}) as Partial<EvmProof>;
  const hex = (s: unknown, n: number) => (typeof s === 'string' && s.length === n * 2 && /^[0-9a-f]*$/.test(s) ? fromHex(s) : null);
  const pk = hex(p.slhPk, SLH_PK_LEN), sig = hex(p.sig, SLH_SIG_LEN), salt = hex(p.salt, N), claimed = hex(p.digest, N);
  const formatOk = p.v === 2 && p.scheme === 'SLH-DSA-SHA2-128s' && !!pk && !!sig && !!salt && !!claimed && typeof p.address === 'string';
  let actual: Bytes | null = null;
  try { actual = launchDigest(input); } catch { /* shown as a failed digest */ }
  const address = pk ? planckAddress(pk) : null, addressOk = !!address && address === p.address;
  const digestOk = !!actual && !!claimed && equal(actual, claimed);
  const sigOk = !!actual && !!pk && !!sig && slhVerify(sig, actual, pk);
  const saltOk = !!actual && !!pk && !!sig && !!salt && equal(salt.slice(0, COMMIT_LEN), launchCommit(pk, actual, sig));
  const checks: EvmCheck[] = [
    { name: 'format', ok: formatOk, detail: formatOk ? 'SLH-DSA-SHA2-128s, v2' : 'the proof is missing a field or has a wrong size' },
    { name: 'address', ok: addressOk, detail: addressOk ? address! : 'the address does not belong to the public key' },
    { name: 'digest', ok: digestOk, detail: digestOk ? toHex(actual!) : 'the digest does not match this token' },
    { name: 'signature', ok: sigOk, detail: sigOk ? `${SLH_SIG_LEN} bytes` : 'the signature does not match this token and key' },
    { name: 'salt', ok: saltOk, detail: saltOk ? toHex(salt!) : 'the salt does not carry this signature' },
  ];
  return { ok: checks.every((c) => c.ok), checks };
}
