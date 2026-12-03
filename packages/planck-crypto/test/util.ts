import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const vector = (name: string) => JSON.parse(readFileSync(new URL(`../vectors/${name}`, import.meta.url), 'utf8'));
export const vectorText = (name: string) => readFileSync(new URL(`../vectors/${name}`, import.meta.url), 'utf8');
export const h = (label: string) => new Uint8Array(createHash('sha256').update(label).digest());
export const hex = (s: string) => Uint8Array.from(Buffer.from(s, 'hex'));
export const flip = (b: Uint8Array, at: number, bit = 1) => {
  const out = b.slice();
  out[at] ^= bit;
  return out;
};

/** mulberry32: small seeded random numbers, so a failing run can be repeated. */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, int: (n: number) => Math.floor(next() * n), pick: <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)] };
}

/** WOTS verifier written from the spec alone, with node:crypto only. Nothing from src is used. */
export function specVerify(sig: Buffer, digest: Buffer, vaultId: Buffer): boolean {
  if (sig.length !== 2176) return false;
  const sha = (...parts: Buffer[]) => {
    const c = createHash('sha256');
    for (const p of parts) c.update(p);
    return c.digest();
  };
  const d: number[] = [];
  for (let i = 0; i < 32; i++) {
    d.push(Math.floor(digest[i] / 16));
    d.push(digest[i] % 16);
  }
  const c = d.reduce((sum, x) => sum + (15 - x), 0);
  d.push(Math.floor(c / 256) % 16, Math.floor(c / 16) % 16, c % 16);
  const pub = sig.subarray(0, 32);
  const ends: Buffer[] = [];
  for (let i = 0; i < 67; i++) {
    let x = Buffer.from(sig.subarray(32 + i * 32, 64 + i * 32));
    for (let j = d[i]; j <= 14; j++) x = sha(pub, Buffer.from([i]), Buffer.from([j]), x);
    ends.push(x);
  }
  return sha(pub, ...ends).equals(vaultId);
}
