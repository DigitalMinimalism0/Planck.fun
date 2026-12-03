import 'server-only';
import { NextResponse } from 'next/server';

export class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }
export const bad = (m: string): never => { throw new HttpError(400, m); };

const buckets = new Map<string, { n: number; reset: number }>();
/** Best-effort limit per instance and IP. Put a real limiter (Vercel WAF) in front for anything stricter. */
export function rateLimit(req: Request, name: string, max: number, windowMs = 60_000) {
  const ip = req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'local';
  const key = `${name}:${ip}`, now = Date.now();
  if (buckets.size > 10_000) for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
  const b = buckets.get(key);
  if (!b || b.reset < now) { buckets.set(key, { n: 1, reset: now + windowMs }); return; }
  if (++b.n > max) throw new HttpError(429, 'Too many requests. Wait a minute.');
}

/** Wraps a handler: known errors become JSON, unknown ones are logged and hidden. */
export function handler(fn: (req: Request, ctx: any) => Promise<Response>) {
  return async (req: Request, ctx: any) => {
    try { return await fn(req, ctx); } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
      console.error(`[api] ${new URL(req.url).pathname}`, e instanceof Error ? e.message : e);
      return NextResponse.json({ error: 'The measurement collapsed.' }, { status: 500 });
    }
  };
}
export async function readJson(req: Request, max = 100_000): Promise<unknown> {
  const t = await req.text();
  if (t.length > max) throw new HttpError(413, 'Too large.');
  try { return JSON.parse(t); } catch { throw new HttpError(400, 'Not valid JSON.'); }
}
