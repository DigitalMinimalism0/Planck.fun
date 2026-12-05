import type { Metadata } from 'next';
import { EmitIsland } from '@/components/islands';
import { publicConfig } from '@/lib/config';

export const metadata: Metadata = { title: 'Launch a coin', description: 'Connect a wallet, add a picture and a name, and launch on pump.fun, Flap or Pons.' };

export default function EmitPage() {
  return (
    <div className="wrap wrap--s page">
      <div className="page-head"><h1>Launch a coin</h1><p>A chain, a picture, a name and a ticker. Everything else is optional.</p></div>
      <EmitIsland fee={publicConfig.platformFeeSol} />
    </div>
  );
}
