'use client';
import { useEffect, useRef, useState } from 'react';
import { useEvmWallet } from '@/lib/client/evm';
import { useWalletSummary } from '@/lib/client/wallet';
import { short } from '@/components/ui/format';
import { WalletDialog, type WalletKind } from './WalletDialog';

/** The wallets a visitor has connected. */
export function useWallets() {
  const s = useWalletSummary(), e = useEvmWallet();
  return { solana: s.address, evm: e.address as string | null, connecting: s.connecting || e.connecting, error: s.error ?? e.error };
}

export default function Account() {
  const w = useWallets(), [open, setOpen] = useState(false), n = Number(!!w.solana) + Number(!!w.evm), had = useRef(0);
  useEffect(() => { if (n > had.current) setOpen(false); had.current = n; }, [n]);
  const a = w.solana ?? w.evm;
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)} disabled={w.connecting}>{w.connecting ? 'Connecting…' : a ? <span className="who-btn"><i />{short(a)}{n > 1 && <small>+1</small>}</span> : 'Connect'}</button>
      <WalletDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** A connect button that can stand anywhere. */
export function ConnectButton({ big, need, children = 'Connect wallet' }: { big?: boolean; need?: WalletKind; children?: string }) {
  const w = useWallets(), [open, setOpen] = useState(false), has = need ? w[need] : w.solana ?? w.evm;
  if (has) return null;
  return (
    <>
      <button type="button" className={`btn btn--go${big ? ' btn--big btn--wide' : ''}`} disabled={w.connecting} onClick={() => setOpen(true)}>{w.connecting ? 'Connecting…' : children}</button>
      <WalletDialog open={open} onClose={() => setOpen(false)} need={need} />
      {w.error && <p className="err" role="alert">{w.error}</p>}
    </>
  );
}
