import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import { get, put } from '@vercel/blob';
import { cidV1Raw, verifyRawCid } from '@planck/crypto';
import { like } from 'drizzle-orm';
import { db, schema } from '@/db';
import { cidOf, publicConfig } from '../config';
import { isLocal } from './env';

const DIR = process.env.PLANCK_IPFS_DIR || path.join(process.cwd(), '.pgdata-ipfs');

/** Without a Pinata account the site keeps the files itself, under the CID of their bytes, and serves them at /ipfs/<cid>. */
const hosted = () => !process.env.PINATA_JWT && !!process.env.BLOB_READ_WRITE_TOKEN;
const ownUrl = (cid: string) => `${publicConfig.siteUrl.replace(/\/+$/, '')}/ipfs/${cid}`;
/** The image address that the quantum key signs. */
export const imageUri = (cid: string) => (hosted() ? ownUrl(cid) : `ipfs://${cid}`);
export const metadataUri = (cid: string) => (hosted() ? ownUrl(cid) : `https://ipfs.io/ipfs/${cid}`);

/** Pins bytes and returns a CIDv1. Locally, writes to a folder under the real CID of those bytes. */
export async function pin(bytes: Uint8Array, filename: string, mime: string): Promise<string> {
  const jwt = process.env.PINATA_JWT;
  if (jwt) {
    const form = new FormData();
    form.append('file', new Blob([bytes as BlobPart], { type: mime }), filename);
    form.append('pinataOptions', JSON.stringify({ cidVersion: 1 }));
    form.append('pinataMetadata', JSON.stringify({ name: filename }));
    const r = await fetch('https://api.pinata.cloud/pinning/pinFileToIPFS', {
      method: 'POST', headers: { Authorization: `Bearer ${jwt}` }, body: form, signal: AbortSignal.timeout(45_000),
    });
    if (!r.ok) throw new Error(`Pinata answered ${r.status}`);
    const cid = (await r.json()).IpfsHash as string;
    if (!cidOf(cid)) throw new Error('Pinata returned an unexpected CID');
    return cid;
  }
  const cid = cidV1Raw(bytes);
  if (hosted()) {
    await put(`ipfs/${cid}`, Buffer.from(bytes), { access: 'public', contentType: mime, addRandomSuffix: false, allowOverwrite: true, abortSignal: AbortSignal.timeout(45_000) });
    return cid;
  }
  if (!isLocal) throw new Error('No file storage is set');
  await fs.mkdir(DIR, { recursive: true });
  await fs.writeFile(path.join(DIR, cid), bytes);
  await fs.writeFile(path.join(DIR, `${cid}.type`), mime);
  return cid;
}

/** A file this site keeps. The bytes are checked against the CID before they are served. */
export async function readOwn(cid: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  if (!cidOf(cid)) return null;
  if (!process.env.BLOB_READ_WRITE_TOKEN) return readLocal(cid);
  try {
    const r = await get(`ipfs/${cid}`, { access: 'public', abortSignal: AbortSignal.timeout(12_000) });
    if (!r || r.statusCode !== 200) return null;
    const bytes = new Uint8Array(await new Response(r.stream).arrayBuffer());
    return verifyRawCid(cid, bytes) ? { bytes, mime: r.blob.contentType } : null;
  } catch (e) { console.error('[files]', e instanceof Error ? e.message : e); return null; }
}

async function readLocal(cid: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  if (!isLocal || !cidOf(cid)) return null;
  try {
    const bytes = await fs.readFile(path.join(DIR, cid));
    const mime = await fs.readFile(path.join(DIR, `${cid}.type`), 'utf8').catch(() => 'application/octet-stream');
    return { bytes: new Uint8Array(bytes), mime };
  } catch { return null; }
}

/** File type from the first bytes. The name and the declared type are not trusted, and SVG is never accepted. */
export function sniff(b: Uint8Array): { mime: string; ext: string } | null {
  const at = (o: number, ...v: number[]) => v.every((x, i) => b[o + i] === x);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { mime: 'image/png', ext: 'png' };
  if (at(0, 0xff, 0xd8, 0xff)) return { mime: 'image/jpeg', ext: 'jpg' };
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return { mime: 'image/gif', ext: 'gif' };
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return { mime: 'image/webp', ext: 'webp' };
  return null;
}

/** The image of a listed coin that lives on IPFS. Only listed coins, so this is not an open proxy. */
export async function readListedImage(cid: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  if (!cidOf(cid)) return null;
  const row = (await (await db()).select({ image: schema.coins.image }).from(schema.coins).where(like(schema.coins.image, `%${cid}`)).limit(1))[0];
  return row && cidOf(row.image) === cid ? fromGateways(cid) : null;
}

/** An image that was uploaded here a moment ago. */
export async function readUploaded(cid: string) {
  const own = await readOwn(cid);
  return own ?? fromGateways(cid);
}

async function fromGateways(cid: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  for (const g of publicConfig.gateways.filter((x) => x.startsWith('http'))) {
    try {
      const r = await fetch(`${g}/${cid}`, { signal: AbortSignal.timeout(10_000), cache: 'no-store' });
      if (!r.ok || Number(r.headers.get('content-length') ?? 0) > 4_000_000) continue;
      const bytes = new Uint8Array(await r.arrayBuffer());
      const kind = sniff(bytes);
      if (!kind || bytes.length > 4_000_000 || verifyRawCid(cid, bytes) === false) continue;
      return { bytes, mime: kind.mime };
    } catch { /* next gateway */ }
  }
  return null;
}

/** Fetches JSON by CID, trying each gateway, and checks the bytes against the CID when that is possible. */
export async function fetchCidJson(cid: string, maxBytes = 200_000): Promise<unknown> {
  const own = await readOwn(cid);
  if (own && own.bytes.length <= maxBytes) return JSON.parse(new TextDecoder().decode(own.bytes));
  for (const g of publicConfig.gateways.filter((x) => x.startsWith('http'))) {
    try {
      const r = await fetch(`${g}/${cid}`, { signal: AbortSignal.timeout(12_000) });
      if (!r.ok) continue;
      const buf = new Uint8Array(await r.arrayBuffer());
      if (buf.length > maxBytes || verifyRawCid(cid, buf) === false) continue;
      return JSON.parse(new TextDecoder().decode(buf));
    } catch { /* next gateway */ }
  }
  throw new Error('IPFS content is not reachable yet');
}
