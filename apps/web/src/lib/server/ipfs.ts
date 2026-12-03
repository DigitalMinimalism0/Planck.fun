import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import { cidV1Raw, verifyRawCid } from '@planck/crypto';
import { cidOf, publicConfig } from '../config';
import { isLocal } from './env';

const DIR = process.env.PLANCK_IPFS_DIR || path.join(process.cwd(), '.pgdata-ipfs');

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
  if (!isLocal) throw new Error('PINATA_JWT is not set');
  const cid = cidV1Raw(bytes);
  await fs.mkdir(DIR, { recursive: true });
  await fs.writeFile(path.join(DIR, cid), bytes);
  await fs.writeFile(path.join(DIR, `${cid}.type`), mime);
  return cid;
}

export async function readLocal(cid: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  if (!isLocal || !cidOf(cid)) return null;
  try {
    const bytes = await fs.readFile(path.join(DIR, cid));
    const mime = await fs.readFile(path.join(DIR, `${cid}.type`), 'utf8').catch(() => 'application/octet-stream');
    return { bytes: new Uint8Array(bytes), mime };
  } catch { return null; }
}

/** Fetches JSON by CID, trying each gateway, and checks the bytes against the CID when that is possible. */
export async function fetchCidJson(cid: string, maxBytes = 200_000): Promise<unknown> {
  const local = await readLocal(cid);
  if (local) return JSON.parse(new TextDecoder().decode(local.bytes));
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
