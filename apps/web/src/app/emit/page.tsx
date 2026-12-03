import type { Metadata } from 'next';
import { Dot } from '@/components/ui/Art';
import { EmitIsland } from '@/components/islands';
import { publicConfig } from '@/lib/config';

export const metadata: Metadata = { title: 'Launch a coin', description: 'Launch a coin on pump.fun in three steps, signed with a quantum-safe key.' };

export default function EmitPage() {
  return (
    <div className="wrap page">
      <div className="page-head"><h1>Launch a coin</h1><p>Three steps, about two minutes. You pay nothing until the last one.</p><Dot n="coin" size={264} /></div>
      <EmitIsland fee={publicConfig.platformFeeSol} />
    </div>
  );
}
