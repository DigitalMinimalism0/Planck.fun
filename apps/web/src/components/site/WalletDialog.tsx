'use client';
import Link from 'next/link';
import { useEffect, useRef, type ReactNode } from 'react';
import { useEvmWallet } from '@/lib/client/evm';
import { usePlanckKey } from '@/lib/client/planck-key';
import { useWalletSummary } from '@/lib/client/wallet';
import { CHAINS, type ChainId } from '@/lib/chains';
import { ChainIcon } from '@/components/coin/parts';
import { IconCross, IconWallet } from '@/components/icons';
import { Copy } from '@/components/ui/bits';
import { short } from '@/components/ui/format';

export type WalletKind = 'solana' | 'evm';

/** `need`: only the wallets of one kind. Without it, both kinds, which can be connected at the same time. */
export function WalletDialog({ open, onClose, need }: { open: boolean; onClose: () => void; need?: WalletKind }) {
  const w = useWalletSummary(), e = useEvmWallet(), k = usePlanckKey(), ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  const list = [...w.wallets].sort((a, b) => Number(b.installed) - Number(a.installed)), any = !!(w.address || e.address);
  const none = !any && !list.some((x) => x.installed) && !e.wallets.length; // a visitor who has no wallet yet
  return (
    <dialog ref={ref} className="dlg" aria-labelledby="wallet-title" onClose={onClose} onClick={(x) => { if (x.target === ref.current) onClose(); }}>
      {open && (
        <div className="stack" style={{ gap: 18 }}>
          <div><div className="dlg-h"><h2 id="wallet-title">{any && !need ? 'Your wallets' : 'Connect a wallet'}</h2><button type="button" className="x" aria-label="Close" onClick={onClose}><IconCross size={18} /></button></div>
            {!any && <p className="dim small" style={{ margin: '4px 0 0' }}>Your wallet pays for transactions and approves them. Planck.fun can never move your money by itself.</p>}
            {none && <p className="note" style={{ margin: '12px 0 0' }}><b>No wallet yet?</b> A wallet is a free browser extension or phone app. Pick one below, install it, and come back to this page.</p>}</div>
          {need !== 'evm' && <Group title="Solana" icons={['solana']} address={w.address} off={w.disconnect} error={w.error}>
            {list.map((x) => <Row key={x.name} icon={x.icon} name={x.name} note={x.installed ? 'Detected' : 'Get it'} onClick={() => x.select()} />)}
          </Group>}
          {need !== 'solana' && <Group title="BNB Chain and Robinhood Chain" icons={['bsc', 'robinhood']} address={e.address} off={e.disconnect} error={e.error}>
            {e.wallets.map((x) => <Row key={x.id} icon={x.icon} name={x.name} note="Detected" onClick={() => void e.connect(x)} />)}
            {!e.wallets.length && <Row icon="" name="MetaMask" note="Get it" onClick={() => window.open('https://metamask.io/download/', '_blank', 'noopener')} />}
          </Group>}
          {any && !need && <div className="menu2"><Link href="/me" onClick={onClose}>My coins and fees</Link><Link href="/hohlraum" onClick={onClose}>Vault{k.status === 'unlocked' ? ' (key open)' : ''}</Link></div>}
        </div>
      )}
    </dialog>
  );
}

function Group({ title, icons, address, off, error, children }: { title: string; icons: ChainId[]; address: string | null; off: () => void; error: string | null; children: ReactNode }) {
  return (
    <section className="wgroup">
      <h3>{icons.map((i) => <ChainIcon key={i} chain={i} />)}{title}</h3>
      {address ? <p className="won"><Copy text={address} show={<span className="mono">{short(address, 6, 6)}</span>} label="wallet address" /><button type="button" className="link" onClick={off}>Disconnect</button></p> : <ul className="wallets">{children}</ul>}
      {error && !address && <p className="err" role="alert">{error}</p>}
    </section>
  );
}
const Row = ({ icon, name, note, onClick }: { icon: string; name: string; note: string; onClick: () => void }) => (
  <li><button type="button" onClick={onClick}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {icon ? <img src={icon} alt="" width={30} height={30} /> : <i className="wblank" aria-hidden="true"><IconWallet size={18} /></i>}
    <span>{name}</span><small>{note}</small>
  </button></li>
);
