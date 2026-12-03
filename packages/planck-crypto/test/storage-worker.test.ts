import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as argon2 from '@noble/hashes/argon2.js';
import { BadSealedKey, openSealed, sealEntropy, slhKeygen, slhVerify, toHex, WorkerStopped, WorkerTimeout, WrongPassword } from '../src/index';
import type { SealedKey, WorkerProgress } from '../src/index';
import { handleRequest } from '../src/worker';
import { createPlanckWorker, estimate, type WorkerLike } from '../src/worker-client';
import { h, hex, vector } from './util';

vi.mock('@noble/hashes/argon2.js', async (original) => {
  const real = await original<typeof argon2>();
  return { ...real, argon2idAsync: vi.fn(real.argon2idAsync) };
});
const kdf = vi.mocked(argon2.argon2idAsync);
const entropy = h('storage');
let sealed: SealedKey;
beforeAll(async () => { sealed = await sealEntropy(entropy, 'correct horse ℏ'); });

describe('storage', () => {
  it('round trip, with the cost from the spec', async () => {
    expect(sealed.kdf).toEqual({ name: 'argon2id', m: 65536, t: 3, p: 1 });
    expect([sealed.salt.length, sealed.iv.length, sealed.ct.length]).toEqual([32, 24, 96]);
    const json = JSON.stringify(sealed);
    expect(json).not.toContain(toHex(entropy));
    expect(toHex(await openSealed(JSON.parse(json), 'correct horse ℏ'))).toBe(toHex(entropy));
    expect(kdf).toHaveBeenCalledTimes(1);
    expect(kdf.mock.calls[0][2]).toMatchObject({ m: 65536, t: 3, p: 1, dkLen: 32 });
  });

  it('salt and iv are new every time', async () => {
    const again = await sealEntropy(entropy, 'correct horse ℏ');
    expect(again.salt).not.toBe(sealed.salt);
    expect(again.iv).not.toBe(sealed.iv);
    expect(again.address).toBe(sealed.address);
  });

  it('wrong password and changed data are WrongPassword', async () => {
    const bump = (s: string) => (s[0] === '0' ? '1' : '0') + s.slice(1);
    const other = vector('keys.json').address;
    const cases: [SealedKey, string][] = [
      [sealed, 'correct horse'], [sealed, ''],
      [{ ...sealed, ct: bump(sealed.ct) }, 'correct horse ℏ'],
      [{ ...sealed, ct: sealed.ct.slice(0, -1) + (sealed.ct.endsWith('0') ? '1' : '0') }, 'correct horse ℏ'],
      [{ ...sealed, iv: bump(sealed.iv) }, 'correct horse ℏ'],
      [{ ...sealed, salt: bump(sealed.salt) }, 'correct horse ℏ'],
      [{ ...sealed, address: other }, 'correct horse ℏ'],
    ];
    for (const [s, p] of cases) await expect(openSealed(s, p)).rejects.toBeInstanceOf(WrongPassword);
  });

  it('a tampered record never reaches the KDF', async () => {
    kdf.mockClear();
    const bad: any[] = [
      null, {}, { ...sealed, v: 2 }, { ...sealed, kdf: undefined },
      { ...sealed, kdf: { ...sealed.kdf, m: 4194304 } }, { ...sealed, kdf: { ...sealed.kdf, m: 8 } },
      { ...sealed, kdf: { ...sealed.kdf, m: '65536' } }, { ...sealed, kdf: { ...sealed.kdf, t: 1e9 } },
      { ...sealed, kdf: { ...sealed.kdf, p: 64 } }, { ...sealed, kdf: { ...sealed.kdf, name: 'argon2d' } },
      { ...sealed, salt: '00' }, { ...sealed, iv: sealed.iv + '00' }, { ...sealed, ct: '' }, { ...sealed, ct: 'x'.repeat(96) },
      { ...sealed, address: 'h1' }, { ...sealed, address: 5 },
    ];
    for (const s of bad) await expect(openSealed(s, 'x')).rejects.toBeInstanceOf(BadSealedKey);
    expect(kdf).not.toHaveBeenCalled();
  });

  it('rejects an empty password and a wrong size', async () => {
    await expect(sealEntropy(entropy, '')).rejects.toThrow();
    await expect(sealEntropy(new Uint8Array(16), 'x')).rejects.toThrow();
  });
});

/** Runs the real worker code, with the same copying of data a real Worker does. */
class FakeWorker implements WorkerLike {
  static made = 0;
  onmessage: WorkerLike['onmessage'] = null;
  onerror: WorkerLike['onerror'] = null;
  onmessageerror: WorkerLike['onmessageerror'] = null;
  dead = false;
  constructor(private silent = false) { FakeWorker.made++; }
  postMessage(m: unknown) {
    const req = structuredClone(m) as any;
    if (this.silent) return;
    setTimeout(async () => {
      const res = structuredClone(await handleRequest(req));
      if (!this.dead) this.onmessage?.({ data: res } as MessageEvent);
    }, 0);
  }
  terminate() { this.dead = true; }
}

describe('worker', () => {
  afterEach(() => { FakeWorker.made = 0; });

  it('keygen, sign, verify, seal and open through the protocol', async () => {
    const w = createPlanckWorker(() => new FakeWorker());
    const seen: WorkerProgress[] = [];
    const keys = await w.slhKeygen(entropy, (p) => seen.push(p));
    expect(toHex(keys.publicKey)).toBe(toHex(slhKeygen(entropy).publicKey));
    expect(seen.at(0)).toEqual({ stage: 'slh-keygen', fraction: 0 });
    expect(seen.at(-1)).toEqual({ stage: 'slh-keygen', fraction: 1 });
    expect(seen.filter((p) => 'fraction' in p && p.fraction === 1)).toHaveLength(1);
    const sig = await w.slhSign(h('m'), keys.secretKey);
    expect(slhVerify(sig, h('m'), keys.publicKey)).toBe(true);
    expect(await w.slhVerify(sig, h('m'), keys.publicKey)).toBe(true);
    expect(await w.slhVerify(sig, h('n'), keys.publicKey)).toBe(false);
    const s = await w.sealEntropy(entropy, 'pw');
    expect(toHex(await w.openSealed(s, 'pw'))).toBe(toHex(entropy));
    await expect(w.openSealed(s, 'no')).rejects.toBeInstanceOf(WrongPassword);
    await expect(w.openSealed({ ...s, v: 9 } as any, 'pw')).rejects.toBeInstanceOf(BadSealedKey);
    await expect(w.slhKeygen(new Uint8Array(3))).rejects.toThrow(/entropy/);
    expect(FakeWorker.made).toBe(1);
  });

  it('a timeout stops the worker, rejects everything, and the next call starts a new one', async () => {
    let silent = true;
    const w = createPlanckWorker(() => new FakeWorker(silent), { slhSign: 50 });
    const progress: number[] = [];
    const a = w.slhSign(h('m'), new Uint8Array(64), (p) => 'fraction' in p && progress.push(p.fraction));
    const b = w.slhVerify(new Uint8Array(1), h('m'), h('k'));
    const results = await Promise.allSettled([a, b]);
    for (const r of results) expect((r as PromiseRejectedResult).reason).toBeInstanceOf(WorkerTimeout);
    silent = false;
    expect(await w.slhVerify(new Uint8Array(1), h('m'), h('k'))).toBe(false);
    expect(FakeWorker.made).toBe(2);
    const count = progress.length;
    await new Promise((r) => setTimeout(r, 250));
    expect(progress).toHaveLength(count);
    expect(progress).not.toContain(1);
  });

  it('terminate and worker errors reject what is running', async () => {
    const w = createPlanckWorker(() => new FakeWorker(true));
    const a = w.slhKeygen(entropy);
    w.terminate();
    await expect(a).rejects.toBeInstanceOf(WorkerStopped);
    const made: FakeWorker[] = [];
    const w2 = createPlanckWorker(() => { const f = new FakeWorker(true); made.push(f); return f; });
    const b = w2.slhKeygen(entropy);
    made[0].onerror!({ message: 'boom' } as ErrorEvent);
    await expect(b).rejects.toThrow('boom');
    const w3 = createPlanckWorker(() => { throw new Error('no worker here'); });
    await expect(w3.slhKeygen(entropy)).rejects.toThrow('no worker here');
  });

  it('the estimate grows, and never reaches 1', () => {
    let last = -1;
    for (let x = 0; x < 100; x += 0.05) {
      const f = estimate(x);
      expect(f).toBeGreaterThanOrEqual(last);
      expect(f).toBeLessThan(1);
      last = f;
    }
    expect(estimate(NaN)).toBe(0);
    expect(hex('00')).toHaveLength(1);
  });
});
