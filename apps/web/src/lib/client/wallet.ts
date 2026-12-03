'use client';
import { useEffect, useMemo, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { WalletReadyState } from '@solana/wallet-adapter-base';

export function useWalletSummary() {
  const w = useWallet();
  const [error, setError] = useState<string | null>(null);
  // Selecting a wallet re-renders first; connect once the selection has settled.
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (!pending || !w.wallet || w.connected || w.connecting) return;
    setPending(false);
    w.connect().catch((e) => setError(e?.message || 'The wallet did not connect.'));
  }, [pending, w]);
  return {
    address: w.publicKey?.toBase58() ?? null,
    connecting: w.connecting || pending,
    error,
    connect() { setError(null); setPending(true); },
    disconnect() { void w.disconnect().catch(() => {}); },
    wallets: useMemo(() => w.wallets.map((x) => ({
      name: x.adapter.name as string, icon: x.adapter.icon,
      installed: x.readyState === WalletReadyState.Installed || x.readyState === WalletReadyState.Loadable,
      select() {
        if (x.readyState !== WalletReadyState.Installed && x.readyState !== WalletReadyState.Loadable) { window.open(x.adapter.url, '_blank', 'noopener'); return; }
        setError(null); w.select(x.adapter.name); setPending(true);
      },
    })), [w]),
  };
}
