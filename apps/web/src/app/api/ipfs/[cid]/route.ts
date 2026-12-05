import { handler, HttpError } from '@/lib/server/http';
import { readListedImage, readOwn } from '@/lib/server/ipfs';

export const dynamic = 'force-dynamic';

/** Serves the files this site keeps, by CID. Any other site may read them, so a proof can be checked elsewhere. */
export const GET = handler(async (_req, ctx) => {
  const { cid } = await ctx.params;
  const f = (await readOwn(cid)) ?? (await readListedImage(cid));
  if (!f) throw new HttpError(404, 'Not found.');
  const safe = /^(image\/(png|jpeg|webp|gif)|application\/json)$/.test(f.mime) ? f.mime : 'application/octet-stream';
  return new Response(f.bytes as BodyInit, { headers: { 'content-type': safe, 'cache-control': 'public, max-age=31536000, s-maxage=31536000, immutable', 'access-control-allow-origin': '*', 'content-security-policy': "default-src 'none'" } });
});
