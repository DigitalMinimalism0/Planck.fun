'use client';
import type { Connection, PublicKey } from '@solana/web3.js';
import { vaultSecrets, type Bytes, type VaultSecrets } from '@planck/crypto';
import { decodeVault, vaultPda, type VaultAccount } from '@planck/hohlraum-client';

export interface ScannedVault {
  secrets: VaultSecrets; pda: PublicKey; status: 'unopened' | 'active' | 'tombstone'; account: VaultAccount | null; lamports: number;
}
/** Walks i = 0, 1, 2 … The first vault that is not a tombstone is the current one. */
export async function scanVaults(c: Connection, programId: PublicKey, entropy: Bytes): Promise<{ chain: ScannedVault[]; current: ScannedVault }> {
  const chain: ScannedVault[] = [];
  for (let start = 0; start < 10_000; start += 8) {
    const batch = Array.from({ length: 8 }, (_, k) => { const s = vaultSecrets(entropy, start + k); return { s, pda: vaultPda(programId, s.vaultId)[0] }; });
    const infos = await c.getMultipleAccountsInfo(batch.map((b) => b.pda), 'confirmed');
    for (let k = 0; k < 8; k++) {
      const info = infos[k];
      const account = info && info.owner.equals(programId) ? decodeVault(info.data) : null;
      const v: ScannedVault = {
        secrets: batch[k].s, pda: batch[k].pda, account, lamports: info?.lamports ?? 0,
        status: !account ? 'unopened' : account.state === 'tombstone' ? 'tombstone' : 'active',
      };
      chain.push(v);
      if (v.status !== 'tombstone') return { chain, current: v };
    }
  }
  throw new Error('Too many vaults.');
}
export const currentVault = async (c: Connection, p: PublicKey, e: Bytes) => (await scanVaults(c, p, e)).current;
