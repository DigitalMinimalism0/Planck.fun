import type { Metadata } from 'next';
import { DeskIsland } from '@/components/islands';
import { publicConfig } from '@/lib/config';

export const metadata: Metadata = { title: 'Vault', description: 'Keep SOL and tokens in a vault that opens only with your vault key.' };

export default function HohlraumPage() {
  return (
    <div className="wrap page">
      <div className="page-head"><h1>Vault</h1><p>A safe on Solana that opens only with your vault key. Someone who steals your wallet still cannot open it.</p></div>
      {!publicConfig.audited && <p className="note note--warn" role="note" style={{ margin: '0 0 16px' }}><b>This program has not been audited.</b> Put in only what you can afford to lose.</p>}
      <DeskIsland />
    </div>
  );
}
