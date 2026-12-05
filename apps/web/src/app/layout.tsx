import type { Metadata, Viewport } from 'next';
import { Geist_Mono, Inter_Tight } from 'next/font/google';
import type { ReactNode } from 'react';
import { WalletRootLoader } from '@/components/islands';
import { Footer, Header } from '@/components/site/chrome';
import { publicConfig } from '@/lib/config';
import './globals.css';
import './how.css';

const sans = Inter_Tight({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' });

const description = 'Connect a wallet and launch a coin on Solana, BNB Chain or Robinhood Chain. Every coin carries a quantum-safe signature.';
const title = 'Planck.fun: launch a coin, signed for the quantum age';
export const metadata: Metadata = {
  metadataBase: new URL(publicConfig.siteUrl),
  title: { default: title, template: '%s — Planck.fun' }, description,
  openGraph: { title, description, siteName: 'Planck.fun', type: 'website', images: ['/og.jpg'] },
  icons: { icon: [{ url: '/icon.svg', type: 'image/svg+xml' }, { url: '/favicon.ico', sizes: 'any' }, { url: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { url: '/icon-512.png', sizes: '512x512', type: 'image/png' }], apple: '/apple-touch-icon.png' },
  twitter: { card: 'summary_large_image', site: '@Planck_Fun', images: ['/og.jpg'] },
};
export const viewport: Viewport = { themeColor: '#F2F3FE', width: 'device-width', initialScale: 1 };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <Header />
        <main id="main">{children}</main>
        <Footer />
        <WalletRootLoader />
      </body>
    </html>
  );
}
