import 'server-only';
import { cidV1Raw } from '@planck/crypto';
import { HttpError } from './http';
import { isLocal } from './env';

/**
 * Flap shows only metadata that went through its own upload, so the picture and the texts are sent there.
 * It returns the CID that goes into the launch. Every launch needs its own.
 */
export async function flapMetadata(image: { bytes: Uint8Array; mime: string }, meta: { description: string; website: string; twitter: string | null; creator: string }): Promise<string> {
  if (isLocal && process.env.PLANCK_FLAP_UPLOAD !== '1') return cidV1Raw(new TextEncoder().encode(JSON.stringify(meta)));
  const form = new FormData();
  form.append('operations', JSON.stringify({ query: 'mutation Create($file: Upload!, $meta: MetadataInput!) { create(file: $file, meta: $meta) }', variables: { file: null, meta: { ...meta, telegram: null } } }));
  form.append('map', JSON.stringify({ 0: ['variables.file'] }));
  form.append('0', new Blob([image.bytes as BlobPart], { type: image.mime }), `image.${image.mime.split('/')[1] ?? 'png'}`);
  try {
    const r = await fetch('https://funcs.flap.sh/api/upload', { method: 'POST', body: form, signal: AbortSignal.timeout(40_000) });
    const cid = ((await r.json()) as { data?: { create?: string } })?.data?.create;
    if (cid && /^(?:bafk|bafy|Qm)[A-Za-z0-9]{40,70}$/.test(cid)) return cid;
    console.error('[flap upload]', r.status);
  } catch (e) { console.error('[flap upload]', e instanceof Error ? e.message : e); }
  throw new HttpError(502, 'Flap did not take the picture. Try again in a minute.');
}
