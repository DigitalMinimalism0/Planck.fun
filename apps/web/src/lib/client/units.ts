/** Decimal text to raw units, exactly. null when the text is not a plain number. */
export function rawOf(text: string, decimals: number): bigint | null {
  const t = text.trim().replace(',', '.');
  if (t === '') return 0n;
  const m = t.match(/^(\d+)(?:\.(\d*))?$/) ?? t.match(/^()\.(\d+)$/);
  if (!m) return null;
  const frac = m[2] ?? '';
  if (frac.length > decimals) return null;
  return BigInt((m[1] || '0') + frac.padEnd(decimals, '0'));
}
export function textOf(raw: bigint | string, decimals: number): string {
  const s = BigInt(raw).toString().padStart(decimals + 1, '0');
  const i = s.slice(0, s.length - decimals), f = decimals ? s.slice(-decimals).replace(/0+$/, '') : '';
  return f ? `${i}.${f}` : i;
}
export const lamportsOf = (sol: string) => rawOf(sol, 9);
