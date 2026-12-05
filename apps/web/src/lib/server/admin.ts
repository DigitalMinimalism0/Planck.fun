import 'server-only';
import { createPublicKey, verify } from 'node:crypto';
import bs58 from 'bs58';
import { desc, eq, ilike, or } from 'drizzle-orm';
import { db, schema } from '@/db';
import { ipfsUrl, isPlatformWallet, PLATFORM_WALLETS } from '../config';
import { adminMessage, readAdminMessage, ADMIN_HOURS, type AdminCoin } from '../shared/admin';
import { HttpError } from './http';

/**
 * Wallets that may open /admin. ADMIN_WALLETS is a comma separated list of public addresses (never a key).
 * Without it, the platform wallets are the admins.
 */
export function adminWallets(): string[] {
  const own = (process.env.ADMIN_WALLETS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return own.length ? own : PLATFORM_WALLETS;
}

const SPKI = Buffer.from('302a300506032b6570032100', 'hex'); // DER prefix of a raw ed25519 public key
export function signedBy(wallet: string, message: string, signature: Uint8Array): boolean {
  try {
    const raw = bs58.decode(wallet);
    if (raw.length !== 32 || signature.length !== 64) return false;
    const key = createPublicKey({ key: Buffer.concat([SPKI, Buffer.from(raw)]), format: 'der', type: 'spki' });
    return verify(null, Buffer.from(message, 'utf8'), key, Buffer.from(signature));
  } catch { return false; }
}

/**
 * Checks the `x-admin` header: a message the wallet signed for this site, not yet expired, from an admin wallet.
 * Nothing is kept on the server; every request carries its own proof.
 */
export function requireAdmin(req: Request, now = Date.now()): string {
  const h = req.headers.get('x-admin');
  if (!h) throw new HttpError(401, 'Sign in with the admin wallet first.');
  let message: string, signature: Uint8Array;
  try {
    const j = JSON.parse(Buffer.from(h, 'base64').toString('utf8')) as { message?: unknown; signature?: unknown };
    if (typeof j.message !== 'string' || typeof j.signature !== 'string' || j.message.length > 600) throw new Error();
    message = j.message; signature = bs58.decode(j.signature);
  } catch { throw new HttpError(401, 'The admin sign-in could not be read. Sign in again.'); }
  const m = readAdminMessage(message);
  if (!m) throw new HttpError(401, 'The admin sign-in could not be read. Sign in again.');
  if (m.host !== new URL(req.url).host && m.host !== (req.headers.get('x-forwarded-host') ?? '')) throw new HttpError(401, 'This sign-in was made for another site.');
  if (adminMessage(m) !== message) throw new HttpError(401, 'The admin sign-in could not be read. Sign in again.');
  if (m.issued > now + 60_000 || m.expires <= now || m.expires - m.issued > ADMIN_HOURS * 3_600_000) throw new HttpError(401, 'The sign-in has expired. Sign in again.');
  if (!signedBy(m.wallet, message, signature)) throw new HttpError(401, 'The signature does not match the wallet.');
  if (!adminWallets().includes(m.wallet)) throw new HttpError(403, 'This wallet is not an admin.');
  return m.wallet;
}


/** Every coin, hidden ones too, newest first. `q` matches name, symbol, address or creator. */
export async function adminCoins(q = '', limit = 300): Promise<AdminCoin[]> {
  const d = await db(), c = schema.coins, needle = q.trim().slice(0, 80);
  const where = needle ? or(ilike(c.name, `%${needle}%`), ilike(c.symbol, `%${needle}%`), eq(c.mint, needle), eq(c.mint, needle.toLowerCase()), eq(c.creator, needle)) : undefined;
  const rows = await d.select().from(c).where(where).orderBy(desc(c.createdAt)).limit(limit);
  return rows.map((r) => ({
    mint: r.mint, chain: r.chain, name: r.name, symbol: r.symbol, image: ipfsUrl(r.image) || (/^https:\/\//.test(r.image) ? r.image : ''), creator: r.creator,
    createdAt: new Date(r.createdAt).toISOString(), hidden: r.hidden, platform: r.platform || isPlatformWallet(r.creator), own: isPlatformWallet(r.creator), signed: !!r.planckAddress,
  }));
}

/** Hides or shows a coin, or marks it as a platform coin. Coins of the platform wallets stay platform coins. */
export async function setCoin(mint: string, change: { hidden?: boolean; platform?: boolean }): Promise<boolean> {
  const set: { hidden?: boolean; platform?: boolean } = {};
  if (typeof change.hidden === 'boolean') set.hidden = change.hidden;
  if (typeof change.platform === 'boolean') set.platform = change.platform;
  if (!Object.keys(set).length) throw new HttpError(400, 'Nothing to change.');
  const r = await (await db()).update(schema.coins).set(set).where(eq(schema.coins.mint, mint)).returning({ mint: schema.coins.mint });
  return r.length > 0;
}
