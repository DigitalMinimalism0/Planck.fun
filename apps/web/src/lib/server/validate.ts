import 'server-only';
import { z } from 'zod';
import { isPubkey } from '../shared/pump';
import { isEvmAddress } from '../chains';
import { cidOf } from '../config';

const bytes = (max: number) => (s: string) => new TextEncoder().encode(s).length <= max;
const clean = (s: string) => !/[\u0000-\u001f\u007f​-‏‪-‮⁠-⁩]/.test(s);
const pubkey = z.string().refine(isPubkey, 'Not a Solana address.');
const hex = (n: number) => z.string().regex(new RegExp(`^[0-9a-f]{${n * 2}}$`), 'Wrong hex length.');
const cid = z.string().refine((s) => cidOf(s) === s, 'Not a CID.');

const texts = {
  name: z.string().min(1).max(32).refine(bytes(32), 'The name is too long.').refine(clean, 'The name has hidden characters.'),
  symbol: z.string().min(1).max(10).refine(bytes(10), 'The ticker is too long.').refine(clean, 'The ticker has hidden characters.'),
  description: z.string().max(1000).default(''),
  twitter: z.string().max(200).regex(/^https:\/\/(x|twitter)\.com\/[A-Za-z0-9_/]+$/, 'Use a full https://x.com link.').or(z.literal('')).default(''),
};
export const prepareSchema = z.object({
  mint: pubkey, creator: pubkey, ...texts,
  // empty: signed by a key made for launching. The creator's wallet signs the metadata address, and so the key, on chain
  imageCid: cid, registration: cid.or(z.literal('')).default(''), slhPk: hex(32), sig: hex(7856),
});
export const prepareEvmSchema = z.object({
  chain: z.enum(['bsc', 'robinhood']), creator: z.string().refine(isEvmAddress, 'Not an address.').transform((s) => s.toLowerCase()), ...texts,
  imageCid: cid, slhPk: hex(32), sig: hex(7856), salt: hex(32),
});
export const confirmEvmSchema = z.object({ chain: z.enum(['bsc', 'robinhood']), hash: z.string().regex(/^0x[0-9a-f]{64}$/, 'Not a transaction hash.'), proof: cid });
export const pinIdentitySchema = z.object({ v: z.literal(1), wallet: pubkey, slhPk: hex(32), statementHex: z.string().regex(/^[0-9a-f]+$/).max(1000), sig: hex(7856) });
const txSig = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{80,90}$/, 'Not a transaction signature.');
export const confirmSchema = z.object({ signature: txSig, sealSignature: txSig.optional(), vaultId: hex(32).optional() });
export const confirmIdentitySchema = z.object({ wallet: pubkey });

export function parse<T extends z.ZodTypeAny>(schema: T, v: unknown): z.output<T> {
  const r = schema.safeParse(v);
  if (r.success) return r.data;
  const i = r.error.issues[0];
  throw Object.assign(new BadInput(`${i.path.join('.') || 'input'}: ${i.message}`));
}
import { HttpError } from './http';
class BadInput extends HttpError { constructor(m: string) { super(400, m); } }
