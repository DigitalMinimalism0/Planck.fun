'use client';
import type { Bytes, SlhKeys } from '@planck/crypto';
import { loadLaunchKey, saveLaunchKey } from './idb';
import { planckWorker } from './worker';

/**
 * The key that signs coins. The browser makes it the first time it is needed, and nobody has to write it down:
 * it signs a coin once and owns nothing. Losing it costs nothing, the next coin is signed by a new one.
 * It comes from random bytes and never from a wallet signature, because a wallet signature is not quantum-safe.
 */
export interface LaunchKey { slh: SlhKeys }
let mine: Promise<LaunchKey> | undefined;
export const launchKey = (): Promise<LaunchKey> => (mine ??= make().catch((e) => { mine = undefined; throw e; }));

async function make(): Promise<LaunchKey> {
  const entropy = await stored();
  return { slh: await planckWorker().slhKeygen(entropy) };
}

/** The bytes lie in this browser's storage, encrypted with a key that scripts may use but cannot read out. */
async function stored(): Promise<Bytes> {
  try {
    const k = await loadLaunchKey();
    if (k) return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: k.iv }, k.key, k.data));
  } catch { /* unreadable: make a new one */ }
  const fresh = crypto.getRandomValues(new Uint8Array(32));
  try {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    await saveLaunchKey({ v: 1, iv, key, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, fresh) });
  } catch { /* private window: the key lives as long as the page */ }
  return fresh;
}
