'use client';
export async function post<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, body instanceof FormData ? { method: 'POST', body } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `The server answered ${r.status}.`);
  return j as T;
}
export async function get<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `The server answered ${r.status}.`);
  return j as T;
}
/** Retries calls that depend on something showing up on chain or on IPFS. */
export async function retry<T>(fn: () => Promise<T>, times = 6, waitMs = 2500): Promise<T> {
  for (let i = 1; ; i++) { try { return await fn(); } catch (e) { if (i >= times) throw e; await new Promise((r) => setTimeout(r, waitMs)); } }
}
