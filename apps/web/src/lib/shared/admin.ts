/** The text an admin wallet signs to open /admin. Built the same way in the browser and on the server. */
export const ADMIN_HOURS = 8;
export interface AdminMessage { host: string; wallet: string; issued: number; expires: number }

export const adminMessage = (m: AdminMessage) =>
  `Planck.fun admin sign-in\n\nThis signature opens the admin page. It costs nothing and moves no funds.\n\nSite: ${m.host}\nWallet: ${m.wallet}\nIssued: ${new Date(m.issued).toISOString()}\nExpires: ${new Date(m.expires).toISOString()}`;

export function readAdminMessage(text: string): AdminMessage | null {
  const f = (k: string) => new RegExp(`^${k}: (.+)$`, 'm').exec(text)?.[1] ?? '';
  const m = { host: f('Site'), wallet: f('Wallet'), issued: Date.parse(f('Issued')), expires: Date.parse(f('Expires')) };
  return m.host && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m.wallet) && Number.isFinite(m.issued) && Number.isFinite(m.expires) ? m : null;
}

/** A coin as the admin page sees it. `own`: launched by a platform wallet, so always a platform coin. */
export interface AdminCoin { mint: string; chain: string; name: string; symbol: string; image: string; creator: string; createdAt: string; hidden: boolean; platform: boolean; own: boolean; signed: boolean }
