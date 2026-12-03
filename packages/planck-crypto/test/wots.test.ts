import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import * as index from '../src/index';
import { toHex, wotsDigits, wotsKeygen, wotsRecoverVaultId, wotsVerify } from '../src/index';
import { wotsSign } from '../src/wots';
import { flip, h, hex, rng, specVerify, vector } from './util';

const v = vector('wots.json');

describe('wots vectors', () => {
  it.each(v.cases as any[])('$name', (c: any) => {
    const { pk, vaultId } = wotsKeygen(hex(c.sk), hex(c.pub));
    expect(pk.map(toHex)).toEqual(c.pk);
    expect(pk).toHaveLength(67);
    expect(toHex(vaultId)).toBe(c.vaultId);
    expect(wotsDigits(hex(c.digest))).toEqual(c.digits);
    expect(toHex(wotsSign(hex(c.sk), hex(c.pub), hex(c.digest)))).toBe(c.sig);
    expect(toHex(wotsRecoverVaultId(hex(c.sig), hex(c.digest)))).toBe(c.vaultId);
    expect(wotsVerify(hex(c.sig), hex(c.digest), hex(c.vaultId))).toBe(true);
    expect(specVerify(Buffer.from(c.sig, 'hex'), Buffer.from(c.digest, 'hex'), Buffer.from(c.vaultId, 'hex'))).toBe(true);
  });

  it.each(v.invalid as any[])('invalid: $name', (c: any) => {
    expect(wotsVerify(hex(c.sig), hex(c.digest), hex(c.vaultId))).toBe(false);
    expect(specVerify(Buffer.from(c.sig, 'hex'), Buffer.from(c.digest, 'hex'), Buffer.from(c.vaultId, 'hex'))).toBe(false);
  });

  it('covers the checksum ends', () => {
    expect(wotsDigits(new Uint8Array(32)).slice(64)).toEqual([3, 12, 0]);
    expect(wotsDigits(new Uint8Array(32).fill(255)).slice(64)).toEqual([0, 0, 0]);
  });
});

describe('wots', () => {
  it('agrees with the independent verifier on random keys and tampering', () => {
    const r = rng(1);
    for (let n = 0; n < 40; n++) {
      const sk = h(`sk${n}`), pub = h(`pub${n}`), digest = h(`d${n}`);
      const { vaultId } = wotsKeygen(sk, pub);
      const sig = wotsSign(sk, pub, digest);
      const spec = (s: Uint8Array, d: Uint8Array) => specVerify(Buffer.from(s), Buffer.from(d), Buffer.from(vaultId));
      expect(wotsVerify(sig, digest, vaultId) && spec(sig, digest)).toBe(true);
      const badSig = flip(sig, r.int(2176), 1 << r.int(8));
      const badDigest = flip(digest, r.int(32), 1 << r.int(8));
      expect([wotsVerify(badSig, digest, vaultId), spec(badSig, digest)]).toEqual([false, false]);
      expect([wotsVerify(sig, badDigest, vaultId), spec(sig, badDigest)]).toEqual([false, false]);
    }
  });

  it('reports 67 chains in order and refuses wrong sizes', () => {
    const seen: number[] = [];
    wotsSign(h('a'), h('b'), h('c'), (i, of) => { expect(of).toBe(67); seen.push(i); });
    expect(seen).toEqual(Array.from({ length: 67 }, (_, i) => i));
    expect(() => wotsSign(new Uint8Array(31), h('b'), h('c'))).toThrow();
    expect(() => wotsSign(h('a'), h('b'), new Uint8Array(33))).toThrow();
    expect(wotsVerify(new Uint8Array(2177), h('c'), h('d'))).toBe(false);
  });

  it('index.ts does not export a raw signer', () => {
    expect(Object.keys(index).filter((k) => /^wotsSign/.test(k))).toEqual([]);
  });

  it('HKDF for a vault matches node:crypto, written out by hand', () => {
    const entropy = h('entropy');
    const prk = createHmac('sha256', 'planck.fun/v1').update(entropy).digest();
    const okm = (info: string, i: number) => createHmac('sha256', prk)
      .update(Buffer.from(info)).update(Buffer.from([i >>> 24, (i >>> 16) & 255, (i >>> 8) & 255, i & 255])).update(Buffer.from([1])).digest('hex');
    for (const i of [0, 1, 255, 256, 65536, 0xffffffff]) {
      const s = index.vaultSecrets(entropy, i);
      expect(toHex(s.sk)).toBe(okm('hohlraum/sk/', i));
      expect(toHex(s.pub)).toBe(okm('hohlraum/pub/', i));
    }
    for (const i of [-1, 1.5, 2 ** 32, NaN]) expect(() => index.vaultSecrets(entropy, i)).toThrow();
  });
});
