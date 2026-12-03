'use client';
import { useMemo, type ReactNode } from 'react';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import { PhantomWalletAdapter } from '@solana/wallet-adapter-phantom';
import { SolflareWalletAdapter } from '@solana/wallet-adapter-solflare';
import { BackpackWalletAdapter } from '@solana/wallet-adapter-backpack';
import { endpoint } from './connection';
import { PlanckKeyProvider } from './planck-key';
import { RegistrationProvider } from './registration';

export function AppProviders({ children }: { children: ReactNode }) {
  const wallets = useMemo(() => [new PhantomWalletAdapter(), new SolflareWalletAdapter(), new BackpackWalletAdapter()], []);
  return (
    <ConnectionProvider endpoint={endpoint()}>
      <WalletProvider wallets={wallets} autoConnect>
        <PlanckKeyProvider><RegistrationProvider>{children}</RegistrationProvider></PlanckKeyProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
