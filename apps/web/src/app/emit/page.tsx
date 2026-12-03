import type { Metadata } from 'next';
import { EmitIsland } from '@/components/islands';
import { publicConfig } from '@/lib/config';

export const metadata: Metadata = { title: 'Emit a coin', description: 'Launch a coin on pump.fun, signed with a post-quantum key.' };

export default function EmitPage() {
  return (
    <>
      <header className="open"><h1>Emit <span className="it">a coin</span></h1><span className="fraktur" lang="de">Aussenden</span></header>
      <EmitIsland fee={publicConfig.platformFeeSol} />
    </>
  );
}
