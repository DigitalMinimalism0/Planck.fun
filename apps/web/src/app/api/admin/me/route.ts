import { NextResponse } from 'next/server';
import { handler, rateLimit } from '@/lib/server/http';
import { requireAdmin } from '@/lib/server/admin';

export const dynamic = 'force-dynamic';

/** Answers who is signed in, or 401/403. The admin page asks this right after the wallet has signed. */
export const GET = handler(async (req) => {
  rateLimit(req, 'admin', 120);
  return NextResponse.json({ wallet: requireAdmin(req) }, { headers: { 'cache-control': 'no-store' } });
});
