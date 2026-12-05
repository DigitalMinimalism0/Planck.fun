import { like } from 'drizzle-orm';
import { db, schema } from '@/db';
import { publicConfig } from '@/lib/config';

export const dynamic = 'force-dynamic';

/** The link that coins on BNB Chain and Robinhood Chain carry. Its last part is a hash of their quantum signature. */
export async function GET(_: Request, ctx: { params: Promise<{ commit: string }> }) {
  const { commit } = await ctx.params;
  let to = '/';
  if (/^[0-9a-f]{48}$/.test(commit)) {
    const row = (await (await db()).select({ mint: schema.coins.mint }).from(schema.coins).where(like(schema.coins.salt, `${commit}%`)).limit(1).catch(() => []))[0];
    if (row) to = `/coin/${row.mint}`;
  }
  return new Response(null, { status: 302, headers: { location: new URL(to, publicConfig.local ? _.url : publicConfig.siteUrl).toString(), 'cache-control': 'no-store' } });
}
