import { createHash } from 'node:crypto';
import { base58 } from '@scure/base';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildVectors } from '../scripts/vectors';
import {
  BadPhrase, cidV1Raw, emitDigest, entropyToPhrase, fromHex, generateEntropy, parseRegistrationMemo, phraseToEntropy,
  planckAddress, registrationMemo, registrationStatement, signRegistration, slhKeygen, slhSign, slhVerify, spectralLines,
  toHex, utf8, vaultSecrets, verifyPlanckProof, verifyRawCid, verifyRegistration, withdrawDigest,
} from '../src/index';
import type { EmitInput, PlanckProof, SlhKeys } from '../src/index';
import { flip, h, hex, vector, vectorText } from './util';

const kv = vector('keys.json');
const ev = vector('emit.json');
const rv = vector('register.json');
const wv = vector('withdraw.json');
let keys: SlhKeys;
beforeAll(() => { keys = slhKeygen(hex(kv.entropy)); });

describe('vector files', () => {
  it('are exactly what the generator writes now, with LF endings', () => {
    for (const [name, text] of Object.entries(buildVectors())) {
      expect(vectorText(name) === text, name).toBe(true);
      expect(text.includes('\r')).toBe(false);
    }
  });
});

describe('keys', () => {
  it('match the vectors', () => {
    const e = hex(kv.entropy);
    expect(entropyToPhrase(e)).toBe(kv.phrase);
    expect(toHex(phraseToEntropy(kv.phrase))).toBe(kv.entropy);
    expect(toHex(keys.publicKey)).toBe(kv.slhPk);
    expect([keys.publicKey.length, keys.secretKey.length]).toEqual([32, 64]);
    expect(planckAddress(keys.publicKey)).toBe(kv.address);
    const raw = createHash('sha256').update('planck.fun/addr/v1').update(Buffer.from(kv.slhPk, 'hex')).digest().subarray(0, 20);
    expect(kv.address).toBe('h1' + base58.encode(raw));
    for (const v of kv.vaults) {
      const s = vaultSecrets(e, v.index);
      expect([toHex(s.sk), toHex(s.pub), toHex(s.vaultId)]).toEqual([v.sk, v.pub, v.vaultId]);
    }
  });

  it('phrases round trip and messy input is accepted', () => {
    for (let i = 0; i < 50; i++) {
      const e = generateEntropy();
      const p = entropyToPhrase(e);
      expect(p.split(' ')).toHaveLength(24);
      expect(toHex(phraseToEntropy(`  ${p.toUpperCase().split(' ').join('  \n\t')} `))).toBe(toHex(e));
    }
  });

  it('bad phrases throw BadPhrase and never repeat the words', () => {
    const words: string[] = kv.phrase.split(' ');
    const bad = [
      '', words.slice(0, 23).join(' '), [...words, 'abandon'].join(' '),
      [...words.slice(0, 23), 'planckish'].join(' '),
      [words[1], words[0], ...words.slice(2)].join(' '),
      [...words.slice(0, 12)].join(' '),
      'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about',
    ];
    for (const p of bad) {
      let err: unknown;
      try { phraseToEntropy(p); } catch (e) { err = e; }
      expect(err).toBeInstanceOf(BadPhrase);
      expect((err as Error).message).not.toMatch(/planckish|dutch|abandon/);
    }
    expect(() => entropyToPhrase(new Uint8Array(16))).toThrow();
  });
});

const inputOf = (c: any): EmitInput => ({ creator: hex(c.creator), mint: hex(c.mint), name: c.tokenName, symbol: c.symbol, image: c.image });

describe('emit', () => {
  it('digests match the vectors and a digest written out with node:crypto', () => {
    const be = (n: number) => Buffer.from([n >> 8, n & 255]);
    for (const c of [...ev.cases, ...ev.digestOnly]) {
      const p = [c.tokenName, c.symbol, c.image].map((s: string) => Buffer.from(s, 'utf8'));
      const d = createHash('sha256').update('planck.fun/emit/v1\n').update(Buffer.from(c.creator, 'hex')).update(Buffer.from(c.mint, 'hex'))
        .update(be(p[0].length)).update(p[0]).update(be(p[1].length)).update(p[1]).update(be(p[2].length)).update(p[2]).digest('hex');
      expect(toHex(emitDigest(inputOf(c)))).toBe(c.digest);
      expect(d).toBe(c.digest);
    }
    expect(ev.digestOnly[0].digest).not.toBe(ev.digestOnly[1].digest);
  });

  it('signatures: valid ones verify, tampered ones do not, signing is deterministic', () => {
    for (const c of [...ev.cases, ...ev.tampered]) {
      expect(slhVerify(hex(c.sig), hex(c.digest), hex(c.slhPk)), c.name).toBe(c.valid);
    }
    const c = ev.cases[0];
    expect(toHex(slhSign(hex(c.digest), keys.secretKey))).toBe(c.sig);
    expect(c.sig).toHaveLength(7856 * 2);
    expect(slhVerify(hex(c.sig).slice(1), hex(c.digest), hex(c.slhPk))).toBe(false);
    expect(slhVerify(hex(c.sig), hex(c.digest), new Uint8Array(31))).toBe(false);
    expect(slhVerify(null as any, hex(c.digest), hex(c.slhPk))).toBe(false);
  });

  it('rejects text that is too long or broken, and wrong key sizes', () => {
    const base = inputOf(ev.cases[0]);
    expect(() => emitDigest({ ...base, name: 'a'.repeat(65536) })).toThrow(RangeError);
    expect(() => emitDigest({ ...base, image: '普'.repeat(21846) })).toThrow(RangeError);
    expect(() => emitDigest({ ...base, name: 'a'.repeat(65535) })).not.toThrow();
    expect(() => emitDigest({ ...base, symbol: '\ud800' })).toThrow();
    expect(() => emitDigest({ ...base, symbol: 'x\udc00' })).toThrow();
    expect(() => emitDigest({ ...base, mint: new Uint8Array(31) })).toThrow();
  });

  it('verifyPlanckProof names the check that failed', () => {
    const c = ev.cases[0];
    const input = inputOf(c);
    const proof: PlanckProof = { v: 1, scheme: 'SLH-DSA-SHA2-128s', address: kv.address, slhPk: c.slhPk, registration: 'bafkreia', digest: c.digest, sig: c.sig };
    const failed = (p: any, i = input) => {
      const r = verifyPlanckProof(p, i);
      const names = r.checks.filter((x) => !x.ok).map((x) => x.name);
      expect(r.ok).toBe(names.length === 0);
      return names;
    };
    expect(failed(proof)).toEqual([]);
    expect(failed({ ...proof, address: 'h1abc' })).toEqual(['address']);
    expect(failed({ ...proof, digest: ev.cases[1].digest })).toEqual(['digest']);
    expect(failed({ ...proof, sig: ev.cases[1].sig })).toEqual(['signature']);
    expect(failed(proof, { ...input, symbol: 'HH' })).toEqual(['digest', 'signature']);
    expect(failed(proof, { ...input, mint: h('other mint') })).toEqual(['digest', 'signature']);
    // A copied proof with the digest of the new token filled in still fails.
    const other = { ...input, mint: h('other mint') };
    expect(failed({ ...proof, digest: toHex(emitDigest(other)) }, other)).toEqual(['signature']);
    expect(failed({ ...proof, v: 2 })).toEqual(['format']);
    expect(failed({ ...proof, scheme: 'RSA' })).toEqual(['format']);
    expect(failed({ ...proof, sig: proof.sig.toUpperCase() })).toContain('format');
    expect(failed(null)).toEqual(['format', 'address', 'digest', 'signature']);
    expect(failed({ ...proof, slhPk: toHex(flip(hex(c.slhPk), 0)) })).toEqual(['address', 'signature']);
  });
});

describe('registration', () => {
  it('matches the vectors', () => {
    for (const c of [...rv.cases, ...rv.tampered]) expect(verifyRegistration(c.doc, hex(c.wallet)), c.name).toBe(c.valid);
    const c = rv.cases[0];
    expect(toHex(registrationStatement(hex(c.wallet), hex(c.doc.slhPk)))).toBe(c.statement);
    expect(c.statement).toBe(Buffer.from('planck.fun/register/v1\n').toString('hex') + c.wallet + c.doc.slhPk);
    expect(signRegistration(hex(c.wallet), c.doc.wallet, keys)).toEqual(c.doc);
    expect(() => signRegistration(hex(c.wallet), rv.tampered[1].doc.wallet, keys)).toThrow();
  });

  it('never throws on junk', () => {
    const c = rv.cases[0];
    for (const junk of [null, undefined, 1, 'x', {}, { v: 1 }, { ...c.doc, sig: 5 }, { ...c.doc, sig: 'zz' }, { ...c.doc, slhPk: [] }]) {
      expect(verifyRegistration(junk as any, hex(c.wallet))).toBe(false);
    }
    expect(verifyRegistration(c.doc, new Uint8Array(3))).toBe(false);
  });

  it('memo round trip, strict parsing', () => {
    const c = rv.cases[0];
    expect(parseRegistrationMemo(c.memo)).toEqual({ slhPk: c.doc.slhPk, cid: c.cid });
    for (const m of ['', c.memo + '\n', ' ' + c.memo, c.memo.replace('v1', 'v2'), c.memo.toUpperCase(), c.memo + ':x', `planck:v1:key:${'0'.repeat(63)}:baf`, `planck:v1:key:${'0'.repeat(64)}:`]) {
      expect(parseRegistrationMemo(m), m).toBeNull();
    }
    expect(() => registrationMemo('zz', c.cid)).toThrow();
    expect(() => registrationMemo(c.doc.slhPk, 'a:b')).toThrow();
  });
});

describe('withdraw digest', () => {
  const params = (c: any) => ({
    programId: hex(c.programId), vaultPda: hex(c.vaultPda), recipient: hex(c.recipient), mint: hex(c.mint),
    amount: BigInt(c.amount), nextVaultId: hex(c.nextVaultId),
  });
  it('matches the vectors and a digest written out with node:crypto', () => {
    for (const c of wv.cases) {
      expect(toHex(withdrawDigest(params(c))), c.name).toBe(c.digest);
      const amount = Buffer.alloc(8);
      amount.writeBigUInt64LE(BigInt(c.amount));
      const x = createHash('sha256').update('planck.fun/hohlraum/withdraw/v1');
      for (const f of [c.programId, c.vaultPda, c.recipient, c.mint]) x.update(Buffer.from(f, 'hex'));
      expect(x.update(amount).update(Buffer.from(c.nextVaultId, 'hex')).digest('hex')).toBe(c.digest);
    }
    expect(new Set(wv.cases.map((c: any) => c.digest)).size).toBe(wv.cases.length);
  });
  it('rejects amounts outside u64 and wrong sizes', () => {
    const p = params(wv.cases[0]);
    for (const amount of [-1n, 1n << 64n, 5 as any, '5' as any]) expect(() => withdrawDigest({ ...p, amount })).toThrow(RangeError);
    expect(() => withdrawDigest({ ...p, mint: new Uint8Array(0) })).toThrow();
  });
});

describe('ipfs and spectrum', () => {
  it('raw CIDs', () => {
    // Widely published CID of the empty raw block.
    expect(cidV1Raw(new Uint8Array(0))).toBe('bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku');
    const cid = cidV1Raw(utf8('planck'));
    expect(cid.startsWith('bafkrei')).toBe(true);
    expect(verifyRawCid(cid, utf8('planck'))).toBe(true);
    expect(verifyRawCid(cid, utf8('planck!'))).toBe(false);
    for (const other of ['', 'x', 'bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi', 'QmYwAPJzv5CZsnA625s3Xf2nemtYgPpHdWEz79ojWKPbdG', cid.slice(0, -1), cid.toUpperCase()]) {
      expect(verifyRawCid(other, utf8('planck')), other).toBeNull();
    }
  });
  it('spectral lines are stable and in range', () => {
    const counts = new Set<number>();
    for (let i = 0; i < 300; i++) {
      const d = toHex(h(`spectrum${i}`));
      const lines = spectralLines(d);
      expect(spectralLines(d)).toEqual(lines);
      counts.add(lines.length);
      for (const l of lines) {
        expect(l.wavelength).toBeGreaterThanOrEqual(385);
        expect(l.wavelength).toBeLessThanOrEqual(745);
        expect(l.intensity).toBeGreaterThanOrEqual(0.15);
        expect(l.intensity).toBeLessThanOrEqual(1);
        expect(l.width).toBeGreaterThan(0);
      }
    }
    expect([...counts].sort((a, b) => a - b)).toEqual([14, 15, 16, 17, 18, 19, 20, 21, 22]);
    expect(() => spectralLines('00')).toThrow();
    expect(fromHex(toHex(h('x')))).toEqual(h('x'));
  });
});
