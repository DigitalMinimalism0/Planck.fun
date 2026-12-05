import { sha256 } from '@noble/hashes/sha2.js';
import { slh_dsa_sha2_128s } from '@noble/post-quantum/slh-dsa.js';
import { assertLen, concat, equal, fromHex, toHex, u16be, utf8 } from './bytes';
import { DOMAIN_EMIT, N, SLH_PK_LEN, SLH_SIG_LEN, SLH_SK_LEN } from './constants';
import { planckAddress } from './key';
import type { Bytes, EmitInput, PlanckProof } from './types';

export function sized(text: string, name: string): Bytes {
  const b = utf8(text);
  if (b.length > 0xffff) throw new RangeError(`${name}: longer than 65535 bytes`);
  return concat(u16be(b.length), b);
}

export function emitDigest(input: EmitInput): Bytes {
  assertLen(input.creator, N, 'creator');
  assertLen(input.mint, N, 'mint');
  return sha256(
    concat(
      utf8(DOMAIN_EMIT), input.creator, input.mint,
      sized(input.name, 'name'), sized(input.symbol, 'symbol'), sized(input.image, 'image'),
    ),
  );
}

/**
 * Pure SLH-DSA with an empty context. `extraEntropy: false` is the deterministic variant of FIPS 205:
 * the library then uses PK.seed in place of random bytes, so the same input gives the same signature.
 */
export function slhSign(message: Bytes, secretKey: Bytes): Bytes {
  assertLen(secretKey, SLH_SK_LEN, 'secretKey');
  return slh_dsa_sha2_128s.sign(message, secretKey, { extraEntropy: false });
}

/** Never throws: wrong sizes are simply not a valid signature. */
export function slhVerify(sig: Bytes, message: Bytes, publicKey: Bytes): boolean {
  try {
    if (sig.length !== SLH_SIG_LEN || publicKey.length !== SLH_PK_LEN) return false;
    return slh_dsa_sha2_128s.verify(sig, message, publicKey);
  } catch {
    return false;
  }
}

export interface ProofCheck { name: 'format' | 'address' | 'digest' | 'signature'; ok: boolean; detail: string }

function hexOf(s: unknown, length: number): Bytes | null {
  return typeof s === 'string' && s.length === length * 2 && /^[0-9a-f]*$/.test(s) ? fromHex(s) : null;
}

/**
 * Checks a proof against what is really on chain. It works offline, so it does not fetch
 * `registration`: the caller must fetch that document and run verifyRegistration on it.
 */
export function verifyPlanckProof(proof: PlanckProof, input: EmitInput): { ok: boolean; checks: ProofCheck[] } {
  const p = (proof ?? {}) as Partial<PlanckProof>;
  const pk = hexOf(p.slhPk, SLH_PK_LEN);
  const sig = hexOf(p.sig, SLH_SIG_LEN);
  const claimed = hexOf(p.digest, N);
  const formatOk = p.v === 1 && p.scheme === 'SLH-DSA-SHA2-128s' && !!pk && !!sig && !!claimed
    && typeof p.address === 'string' && typeof p.registration === 'string';

  let actual: Bytes | null = null;
  let problem = '';
  try {
    actual = emitDigest(input);
  } catch (e) {
    problem = e instanceof Error ? e.message : 'the token data cannot be hashed';
  }
  const address = pk ? planckAddress(pk) : null;
  const addressOk = address !== null && address === p.address;
  const digestOk = !!actual && !!claimed && equal(actual, claimed);
  // Verified over the digest rebuilt from the token, never over the one the proof claims.
  const sigOk = !!actual && !!pk && !!sig && slhVerify(sig, actual, pk);

  const checks: ProofCheck[] = [
    { name: 'format', ok: formatOk, detail: formatOk ? 'SLH-DSA-SHA2-128s, v1' : 'the proof is missing a field or has a wrong size' },
    { name: 'address', ok: addressOk, detail: addressOk ? address! : 'the address does not belong to the public key' },
    {
      name: 'digest', ok: digestOk,
      detail: digestOk ? toHex(actual!) : problem || 'the digest does not match this token',
    },
    { name: 'signature', ok: sigOk, detail: sigOk ? `${SLH_SIG_LEN} bytes` : 'the signature does not match this token and key' },
  ];
  return { ok: checks.every((c) => c.ok), checks };
}
