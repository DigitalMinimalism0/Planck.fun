import 'server-only';
import { eq } from 'drizzle-orm';
import { PublicKey } from '@solana/web3.js';
import { fromHex, planckAddress, verifyRegistration, type RegistrationDoc } from '@planck/crypto';
import { db, schema } from '@/db';
import { scanRegistration } from '../shared/registration-scan';
import { connection } from './rpc';
import { fetchCidJson } from './ipfs';

/** Reads the wallet's history and stores its earliest valid registration memo. */
export async function indexIdentity(wallet: string) {
  const scan = await scanRegistration(connection(), new PublicKey(wallet));
  if (!scan.first) return null;
  const doc = (await fetchCidJson(scan.first.cid)) as RegistrationDoc;
  if (doc.slhPk !== scan.first.slhPk || !verifyRegistration(doc, new PublicKey(wallet).toBytes())) return null;
  const row = {
    wallet, slhPk: scan.first.slhPk, address: planckAddress(fromHex(scan.first.slhPk)), cid: scan.first.cid,
    signature: scan.first.signature, slot: scan.first.slot, createdAt: new Date((scan.first.blockTime ?? Date.now() / 1000) * 1000),
  };
  const d = await db();
  await d.insert(schema.identities).values(row).onConflictDoUpdate({ target: schema.identities.wallet, set: row });
  return row;
}
export async function identityOf(wallet: string) {
  const d = await db();
  return (await d.select().from(schema.identities).where(eq(schema.identities.wallet, wallet)).limit(1))[0] ?? null;
}
export async function identitiesByAddress(address: string) {
  const d = await db();
  return d.select().from(schema.identities).where(eq(schema.identities.address, address)).limit(20);
}
