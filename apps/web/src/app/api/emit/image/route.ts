import { NextResponse } from 'next/server';
import { bad, handler, HttpError, rateLimit } from '@/lib/server/http';
import { imageUri, pin, sniff } from '@/lib/server/ipfs';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const MAX = 4 * 1024 * 1024;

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
