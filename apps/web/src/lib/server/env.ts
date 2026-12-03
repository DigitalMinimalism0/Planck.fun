import 'server-only';
import { PublicKey } from '@solana/web3.js';

export const isLocal = process.env.NEXT_PUBLIC_PLANCK_LOCAL === '1';
export const rpcUrl = () => process.env.RPC_URL || process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';

/** Platform fee in lamports. A wrong value stops emitting instead of charging something unexpected. */
export function platformFee(): { lamports: number; treasury: string | null } {
  const raw = (process.env.PLATFORM_FEE_SOL || '0').trim();
  if (!/^\d+(\.\d{1,9})?$/.test(raw)) throw new Error('PLATFORM_FEE_SOL must be a plain number of SOL');
  const lamports = Math.round(Number(raw) * 1e9);
  if (lamports === 0) return { lamports: 0, treasury: null };
  if (lamports > 1e9) throw new Error('PLATFORM_FEE_SOL above 1 SOL is refused');
  const t = process.env.NEXT_PUBLIC_TREASURY;
  if (!t) throw new Error('PLATFORM_FEE_SOL is set but NEXT_PUBLIC_TREASURY is empty');
  return { lamports, treasury: new PublicKey(t).toBase58() };
}
