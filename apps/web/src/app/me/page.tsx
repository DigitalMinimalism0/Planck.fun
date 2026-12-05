import type { Metadata } from 'next';
import { MineIsland } from '@/components/islands';

export const metadata: Metadata = { title: 'My coins', description: 'Your coins on Planck.fun, and the creator fees that wait for you.' };

export default function MePage() {
  return (
    <div className="wrap page">
      <div className="page-head"><h1>My coins</h1><p>Everything you launched, and the creator fees that wait for you.</p></div>
      <MineIsland />
    </div>
  );
}
