import { generateKeyPairSync, sign } from 'node:crypto';
import bs58 from 'bs58';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import { adminWallets, requireAdmin } from '@/lib/server/admin';
import { HttpError } from '@/lib/server/http';
import { adminMessage, readAdminMessage } from '@/lib/shared/admin';
import { PLATFORM_WALLETS } from '@/lib/config';

function wallet() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  return { address: bs58.encode(raw), sign: (m: string) => bs58.encode(sign(null, Buffer.from(m, 'utf8'), privateKey)) };
}
const NOW = Date.parse('2026-12-05T10:00:00Z');
function request(w: ReturnType<typeof wallet>, o: { host?: string; issued?: number; expires?: number; message?: (m: string) => string; signer?: ReturnType<typeof wallet> } = {}) {
  const m = { host: o.host ?? 'www.planck.fun', wallet: w.address, issued: o.issued ?? NOW - 60_000, expires: o.expires ?? NOW + 3_600_000 };
  const text = adminMessage(m), sent = o.message ? o.message(text) : text;
  const header = Buffer.from(JSON.stringify({ message: sent, signature: (o.signer ?? w).sign(sent) })).toString('base64');
  return new Request('https://www.planck.fun/api/admin/me', { headers: { 'x-admin': header } });
}
const status = (f: () => unknown) => { try { f(); return 200; } catch (e) { return e instanceof HttpError ? e.status : -1; } };

describe('admin sign-in', () => {
  const kept = process.env.ADMIN_WALLETS;
  afterEach(() => { if (kept === undefined) delete process.env.ADMIN_WALLETS; else process.env.ADMIN_WALLETS = kept; });
  const admin = wallet();
  const as = (...w: string[]) => { process.env.ADMIN_WALLETS = w.join(', '); };

  it('lets an admin wallet in with a fresh signature', () => {
    as(admin.address);
    expect(requireAdmin(request(admin), NOW)).toBe(admin.address);
  });
  it('falls back to the platform wallets when no admin is set', () => {
    delete process.env.ADMIN_WALLETS;
    expect(adminWallets()).toEqual(PLATFORM_WALLETS);
  });
  it('turns away a wallet that is not an admin', () => {
    as(admin.address);
    expect(status(() => requireAdmin(request(wallet()), NOW))).toBe(403);
  });
  it('refuses a missing, forged or changed signature', () => {
    as(admin.address);
    expect(status(() => requireAdmin(new Request('https://www.planck.fun/'), NOW))).toBe(401);
    expect(status(() => requireAdmin(request(admin, { signer: wallet() }), NOW))).toBe(401);
    expect(status(() => requireAdmin(request(admin, { message: (m) => m.replace('moves no funds', 'moves no funds ') }), NOW))).toBe(401);
  });
  it('refuses a signature made for another site', () => {
    as(admin.address);
    expect(status(() => requireAdmin(request(admin, { host: 'evil.example' }), NOW))).toBe(401);
  });
  it('refuses an expired sign-in, or one that would last too long', () => {
    as(admin.address);
    expect(status(() => requireAdmin(request(admin, { expires: NOW - 1 }), NOW))).toBe(401);
    expect(status(() => requireAdmin(request(admin, { expires: NOW + 48 * 3_600_000 }), NOW))).toBe(401);
    expect(status(() => requireAdmin(request(admin, { issued: NOW + 10 * 60_000 }), NOW))).toBe(401);
  });
  it('reads back the text it writes', () => {
    const m = { host: 'localhost:3222', wallet: admin.address, issued: NOW, expires: NOW + 1000 };
    expect(readAdminMessage(adminMessage(m))).toEqual(m);
  });
});
