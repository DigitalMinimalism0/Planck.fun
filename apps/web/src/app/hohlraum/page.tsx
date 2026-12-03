import type { Metadata } from 'next';
import { DeskIsland } from '@/components/islands';
import { publicConfig } from '@/lib/config';

export const metadata: Metadata = { title: 'Vault', description: 'Keep SOL and tokens in a vault that opens only with your quantum key.' };

export default function HohlraumPage() {
  return (
    <>
      {!publicConfig.audited && <div className="banner" role="note"><div className="wrap"><b style={{ fontWeight: 650 }}>This program has not been audited.</b> Put in only what you can afford to lose.</div></div>}
      <div className="wrap page">
        <div className="page-head"><h1>Vault</h1><p>A safe on Solana that opens only with your quantum key. Someone who steals your wallet still cannot open it.</p></div>
        <DeskIsland />
      </div>
    </>
  );
}
