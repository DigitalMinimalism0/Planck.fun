'use client';
import { useEffect, useRef } from 'react';
import { useWalletSummary } from '@/lib/client/wallet';
import { Copy } from '@/components/ui/bits';

export function WalletDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const w = useWalletSummary(), ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={ref} className="dlg" aria-labelledby="wallet-title" onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {open && (w.address ? (
        <>
          <h2 id="wallet-title">Wallet</h2>
          <p className="hex"><Copy text={w.address} label="wallet address" /></p>
          <div className="row" style={{ marginTop: 22 }}>
            <button type="button" className="btn" onClick={() => { w.disconnect(); onClose(); }}>Disconnect</button>
            <button type="button" className="link" onClick={onClose}>Close</button>
          </div>
        </>
      ) : (
        <>
          <h2 id="wallet-title">Choose a wallet</h2>
          <p style={{ margin: 0 }}>It pays and broadcasts. It cannot open a Hohlraum.</p>
          <ul className="wallets">
            {w.wallets.map((x) => (
              <li key={x.name}><button type="button" onClick={() => x.select()}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {x.icon ? <img src={x.icon} alt="" /> : <span aria-hidden="true" style={{ width: 28, height: 28, border: '1px solid currentColor', display: 'block' }} />}
                <span>{x.name}</span><small>{x.installed ? 'found' : 'not installed'}</small>
              </button></li>
            ))}
          </ul>
          <button type="button" className="link" style={{ marginTop: 18 }} onClick={onClose}>Close</button>
        </>
      ))}
    </dialog>
  );
}
