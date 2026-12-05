import { explorerAccount as acct, explorerTx as tx, type ChainId } from '@/lib/chains';
import { publicConfig } from '@/lib/config';

export const short = (s: string, a = 4, b = 4) => (s.length <= a + b + 1 ? s : `${s.slice(0, a)}…${s.slice(-b)}`);

export function compact(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return n >= 10 ? n.toFixed(0) : n.toFixed(2);
}
export const usd = (n: number) => `$${compact(n)}`;

/** Raw units → decimal string with thin grouping. */
export function units(raw: string, decimals: number, digits = 4): string {
  if (!/^\d+$/.test(raw)) return raw;
  const s = raw.padStart(decimals + 1, '0'), i = s.slice(0, s.length - decimals), f = decimals ? s.slice(s.length - decimals).replace(/0+$/, '') : '';
  const big = i.length > 4 ? '' : f.slice(0, digits).replace(/0+$/, '');
  return i.replace(/\B(?=(\d{3})+$)/g, ',') + (big ? `.${big}` : '');
}
/** Raw units → exact decimal string for an input. */
export function unitsExact(raw: string, decimals: number): string {
  if (!/^\d+$/.test(raw)) return '';
  const s = raw.padStart(decimals + 1, '0'), f = decimals ? s.slice(s.length - decimals).replace(/0+$/, '') : '';
  return s.slice(0, s.length - decimals) + (f ? `.${f}` : '');
}
/** Decimal string → raw units, or null if it is not a number this asset can hold. */
export function toRaw(dec: string, decimals: number): string | null {
  const m = dec.trim().match(/^(\d+)(?:\.(\d*))?$/) ?? (dec.trim().startsWith('.') ? ['', '0', dec.trim().slice(1)] : null);
  if (!m || !/^\d*$/.test(m[2] ?? '') || (m[2] ?? '').length > decimals) return null;
  const r = (m[1] + (m[2] ?? '').padEnd(decimals, '0')).replace(/^0+(?=\d)/, '');
  return r === '0' || r === '' ? null : r;
}

export function age(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 60) return `${Math.floor(s)} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  if (s < 86400 * 60) return `${Math.floor(s / 86400)} d`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

const cluster = publicConfig.cluster as string;
const suffix = cluster === 'devnet' ? '?cluster=devnet' : cluster === 'localnet' ? '?cluster=custom' : '';
export const explorerTx = (sig: string, chain: ChainId = 'solana') => tx(sig, chain) + (chain === 'solana' ? suffix : '');
export const explorerAccount = (a: string, chain: ChainId = 'solana') => acct(a, chain) + (chain === 'solana' ? suffix : '');
