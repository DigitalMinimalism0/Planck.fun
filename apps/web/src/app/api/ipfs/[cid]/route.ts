import { handler, HttpError } from '@/lib/server/http';
import { readLocal } from '@/lib/server/ipfs';

export const dynamic = 'force-dynamic';

/** Local development only: serves files pinned to the local folder. Answers 404 everywhere else. */
export const GET = handler(async (_req, ctx) => {
  const f = await readLocal((await ctx.params).cid);
  if (!f) throw new HttpError(404, 'Not found.');
  const safe = /^(image\/(png|jpeg|webp|gif)|application\/json)$/.test(f.mime) ? f.mime : 'application/octet-stream';
  return new Response(f.bytes as BodyInit, { headers: { 'content-type': safe, 'cache-control': 'public, max-age=31536000, immutable', 'content-security-policy': "default-src 'none'" } });
});
