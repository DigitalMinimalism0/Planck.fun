/**
 * A throwaway wallet for tests on a local chain. It lives in the test process: the page gets a Wallet Standard wallet
 * that asks the test to sign. No key ever reaches the app's code, and the app has no test hooks.
 */
import type { Page } from '@playwright/test';
import { Keypair, VersionedTransaction } from '@solana/web3.js';

export async function injectWallet(page: Page, keypair: Keypair, opts: { onSign?: (txs: VersionedTransaction[]) => void } = {}) {
  await page.exposeFunction('__testSign', (list: string[]) => {
    const txs = list.map((b64) => VersionedTransaction.deserialize(Buffer.from(b64, 'base64')));
    opts.onSign?.(txs);
    return txs.map((tx) => { tx.sign([keypair]); return Buffer.from(tx.serialize()).toString('base64'); });
  });
  await page.addInitScript('globalThis.__name = (f) => f'); // the test runner adds calls to this helper
  await page.addInitScript(({ address, bytes }) => {
    const b64 = (u: Uint8Array) => { let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
    const un = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    const account = {
      address, publicKey: Uint8Array.from(bytes), chains: ['solana:mainnet', 'solana:devnet', 'solana:localnet'],
      features: ['solana:signTransaction', 'solana:signAndSendTransaction', 'solana:signMessage'], label: 'Test',
    };
    let accounts: unknown[] = [];
    const listeners = new Set<(p: unknown) => void>();
    const wallet = {
      version: '1.0.0', name: 'Test Wallet', icon: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4=',
      chains: account.chains, get accounts() { return accounts; },
      features: {
        'standard:connect': { version: '1.0.0', connect: async () => { accounts = [account]; listeners.forEach((l) => l({ accounts })); return { accounts }; } },
        'standard:disconnect': { version: '1.0.0', disconnect: async () => { accounts = []; listeners.forEach((l) => l({ accounts })); } },
        'standard:events': { version: '1.0.0', on: (_: string, l: (p: unknown) => void) => { listeners.add(l); return () => listeners.delete(l); } },
        'solana:signTransaction': {
          version: '1.0.0', supportedTransactionVersions: ['legacy', 0],
          signTransaction: async (...inputs: { transaction: Uint8Array }[]) => {
            const out: string[] = await (window as any).__testSign(inputs.map((i) => b64(i.transaction)));
            return out.map((s) => ({ signedTransaction: un(s) }));
          },
        },
        'solana:signAndSendTransaction': { version: '1.0.0', supportedTransactionVersions: ['legacy', 0], signAndSendTransaction: async () => { throw new Error('not used'); } },
        'solana:signMessage': { version: '1.1.0', signMessage: async () => { throw new Error('Planck never asks for a message signature'); } },
      },
    };
    const register = (api: { register(w: unknown): void }) => api.register(wallet);
    window.addEventListener('wallet-standard:app-ready', (e) => register((e as CustomEvent).detail));
    window.dispatchEvent(new CustomEvent('wallet-standard:register-wallet', { detail: register }));
  }, { address: keypair.publicKey.toBase58(), bytes: [...keypair.publicKey.toBytes()] });
}
