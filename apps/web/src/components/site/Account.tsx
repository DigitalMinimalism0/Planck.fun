'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePlanckKey } from '@/lib/client/planck-key';
import { useWalletSummary } from '@/lib/client/wallet';
import { short } from '@/components/ui/format';
import { WalletDialog } from './WalletDialog';

export default function Account() {
  const w = useWalletSummary(), k = usePlanckKey();
  const [open, setOpen] = useState(false);
  useEffect(() => { if (w.address) setOpen(false); }, [w.address]);
  return (
    <div className="head-right">
      <Link className="badge" href="/hohlraum">
        {k.address ? <><b className="mono">{short(k.address, 6, 4)}</b>{k.status === 'unlocked' ? 'key unlocked' : 'key locked'}</> : <><b>No constant</b>Planck key</>}
      </Link>
      <button type="button" className="btn" onClick={() => setOpen(true)} disabled={w.connecting}>{w.connecting ? 'Connecting' : w.address ? <span className="mono">{short(w.address)}</span> : 'Connect Wallet'}</button>
      <WalletDialog open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
