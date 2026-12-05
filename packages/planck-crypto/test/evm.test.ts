import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { anySalt, cloneCodeHash, create2, fromHex, generateEntropy, launchCommit, launchDigest, mineSalt, planckAddress, slhKeygen, slhSign, toHex, verifyEvmProof, type EvmProof } from '../src/index';

const input = { chainId: 56, factory: fromHex('e2ce6ab80874fa9fa2aae65d277dd6b8e65c9de0'), creator: fromHex('11'.repeat(20)), name: 'Ultraviolet 紫', symbol: 'UV', image: 'ipfs://bafk' };

describe('launches on EVM chains', () => {
  it('the digest is the documented hash', () => {
    const be = (s: string) => { const b = Buffer.from(s, 'utf8'); return Buffer.concat([Buffer.from([b.length >> 8, b.length & 255]), b]); };
    const want = createHash('sha256').update('planck.fun/launch/v1\n').update(Buffer.from([0, 0, 0, 56])).update(input.factory).update(input.creator).update(be(input.name)).update(be(input.symbol)).update(be(input.image)).digest('hex');
    expect(toHex(launchDigest(input))).toBe(want);
  });
  it('create2 gives the address of the EIP-1014 examples', () => {
    // EIP-1014, example 2 and a salted one: init code 0x00
    const h = fromHex('bc36789e7a1e281436464229828f817d6612f7b477d66591ff96a9e064bcc98a'); // keccak256(0x00)
    expect(toHex(create2(new Uint8Array(20), new Uint8Array(32), h))).toBe('4d1a2e2bb4f88f0250f26ffff098b0b30b26bf38');
    expect(toHex(create2(fromHex('deadbeef00000000000000000000000000000000'), new Uint8Array(32), h))).toBe('b928f69bb1d91cd65274e3c79d8986362984fda3');
  });
  it('mining keeps the commitment and finds the ending', () => {
    const commit = fromHex('ab'.repeat(24)), initCodeHash = cloneCodeHash(fromHex('88881b6f03090462a969ec7f48385744eeb63333'));
    const m = mineSalt({ commit, deployer: input.factory, initCodeHash, suffix: '88' });
    expect(toHex(m.address).endsWith('88')).toBe(true);
    expect(toHex(m.salt).startsWith('ab'.repeat(24))).toBe(true);
    expect(toHex(create2(input.factory, m.salt, initCodeHash))).toBe(toHex(m.address));
    expect(toHex(anySalt(commit)).startsWith('ab'.repeat(24))).toBe(true);
    expect(() => mineSalt({ commit, deployer: input.factory, initCodeHash, suffix: 'zz' })).toThrow(RangeError);
  });
  it('a proof holds only for its own launch, and names what is wrong', () => {
    const k = slhKeygen(generateEntropy()), d = launchDigest(input), sig = slhSign(d, k.secretKey);
    const proof: EvmProof = { v: 2, scheme: 'SLH-DSA-SHA2-128s', address: planckAddress(k.publicKey), slhPk: toHex(k.publicKey), digest: toHex(d), sig: toHex(sig), salt: toHex(anySalt(launchCommit(k.publicKey, d, sig))) };
    const failed = (p: any, i = input) => { const r = verifyEvmProof(p, i), names = r.checks.filter((c) => !c.ok).map((c) => c.name); expect(r.ok).toBe(names.length === 0); return names; };
    expect(failed(proof)).toEqual([]);
    expect(failed(proof, { ...input, chainId: 4663 })).toEqual(['digest', 'signature', 'salt']);
    expect(failed(proof, { ...input, creator: fromHex('22'.repeat(20)) })).toEqual(['digest', 'signature', 'salt']);
    expect(failed({ ...proof, salt: '00'.repeat(32) })).toEqual(['salt']);
    expect(failed({ ...proof, sig: '00'.repeat(7856) })).toEqual(['signature', 'salt']);
    expect(failed(null)).toContain('format');
  }, 60_000);
});
