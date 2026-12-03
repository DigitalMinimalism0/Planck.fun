'use client';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { usePlanckKey } from '@/lib/client/planck-key';
import { useWalletSummary } from '@/lib/client/wallet';
import { Copy } from '@/components/ui/bits';

export function WalletDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const w = useWalletSummary(), k = usePlanckKey(), ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  const list = [...w.wallets].sort((a, b) => Number(b.installed) - Number(a.installed));
  return (
    <dialog ref={ref} className="dlg" aria-labelledby="wallet-title" onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {open && (w.address ? (
        <div className="stack">
          <h2 id="wallet-title">Your wallet</h2>
          <p className="hex" style={{ margin: 0 }}><Copy text={w.address} label="wallet address" /></p>
          <p className="dim small" style={{ margin: 0 }}>Quantum key: {k.status === 'unlocked' ? 'unlocked' : k.status === 'locked' ? 'locked' : 'not created yet'}. <Link href="/hohlraum" className="a" onClick={onClose}>{k.address ? 'Manage it' : 'Create it'}</Link></p>
          <div className="row"><button type="button" className="btn" onClick={() => { w.disconnect(); onClose(); }}>Disconnect</button><button type="button" className="link" onClick={onClose}>Close</button></div>
        </div>
      ) : (
        <>
          <h2 id="wallet-title">Connect a wallet</h2>
          <p className="dim small" style={{ margin: 0 }}>Your wallet pays for transactions and approves them. Planck.fun can never move your money by itself.</p>
          <ul className="wallets">
            {list.map((x) => (
              <li key={x.name}><button type="button" onClick={() => x.select()}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {x.icon ? <img src={x.icon} alt="" width={30} height={30} /> : null}
                <span>{x.name}</span><small>{x.installed ? 'Detected' : 'Get it'}</small>
              </button></li>
            ))}
          </ul>
          <button type="button" className="link" style={{ marginTop: 18 }} onClick={onClose}>Close</button>
        </>
      ))}
    </dialog>
  );
}
