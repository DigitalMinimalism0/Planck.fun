import { NextResponse } from 'next/server';
import { bad, handler, HttpError, rateLimit } from '@/lib/server/http';
import { imageUri, pin } from '@/lib/server/ipfs';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const MAX = 4 * 1024 * 1024;

/** File type from the first bytes. The name and the declared type are not trusted, and SVG is never accepted. */
function sniff(b: Uint8Array): { mime: string; ext: string } | null {
  const at = (o: number, ...v: number[]) => v.every((x, i) => b[o + i] === x);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { mime: 'image/png', ext: 'png' };
  if (at(0, 0xff, 0xd8, 0xff)) return { mime: 'image/jpeg', ext: 'jpg' };
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return { mime: 'image/gif', ext: 'gif' };
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return { mime: 'image/webp', ext: 'webp' };
  return null;
}

/** Pins the image first, because the signed digest covers its address. */
export const POST = handler(async (req) => {
  rateLimit(req, 'image', 10);
  if (Number(req.headers.get('content-length') ?? 0) > MAX + 100_000) throw new HttpError(413, 'The image is larger than 4 MB.');
  const form = await req.formData().catch(() => bad('Send the image as a form.'));
  const file = form!.get('image');
  if (!(file instanceof File)) bad('No image was sent.');
  const f = file as File;
  if (f.size === 0 || f.size > MAX) throw new HttpError(413, 'The image is empty or larger than 4 MB.');
  const bytes = new Uint8Array(await f.arrayBuffer());
  const kind = sniff(bytes);
  if (!kind) bad('Only png, jpg, webp and gif images are accepted.');
  const cid = await pin(bytes, `image.${kind!.ext}`, kind!.mime);
  return NextResponse.json({ cid, image: imageUri(cid) });
});
