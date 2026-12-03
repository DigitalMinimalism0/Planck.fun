'use client';
import { useEffect, useState } from 'react';
import { useWalletSummary } from '@/lib/client/wallet';
import { short } from '@/components/ui/format';
import { WalletDialog } from './WalletDialog';

export default function Account() {
  const w = useWalletSummary();
  const [open, setOpen] = useState(false);
  useEffect(() => { if (w.address) setOpen(false); }, [w.address]);
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)} disabled={w.connecting}>{w.connecting ? 'Connecting…' : w.address ? <span className="who-btn"><i />{short(w.address)}</span> : 'Connect wallet'}</button>
      <WalletDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** A connect button that can stand anywhere. */
export function ConnectButton({ big, children = 'Connect wallet' }: { big?: boolean; children?: string }) {
  const w = useWalletSummary(), [open, setOpen] = useState(false);
  if (w.address) return null;
  return (
    <>
      <button type="button" className={`btn btn--go${big ? ' btn--big btn--wide' : ''}`} disabled={w.connecting} onClick={() => setOpen(true)}>{w.connecting ? 'Connecting…' : children}</button>
      <WalletDialog open={open} onClose={() => setOpen(false)} />
      {w.error && <p className="err" role="alert">{w.error}</p>}
    </>
  );
}
