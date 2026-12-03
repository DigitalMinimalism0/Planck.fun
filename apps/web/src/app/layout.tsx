import type { Metadata, Viewport } from 'next';
import { EB_Garamond, Instrument_Serif, JetBrains_Mono, UnifrakturCook } from 'next/font/google';
import type { ReactNode } from 'react';
import { WalletRootLoader } from '@/components/islands';
import { Footer, Header } from '@/components/site/chrome';
import { publicConfig } from '@/lib/config';
import './globals.css';

const display = Instrument_Serif({ subsets: ['latin'], weight: '400', style: ['normal', 'italic'], variable: '--font-display', display: 'swap' });
const body = EB_Garamond({ subsets: ['latin', 'latin-ext'], style: ['normal', 'italic'], variable: '--font-body', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], weight: '400', variable: '--font-mono', display: 'swap' });
const fraktur = UnifrakturCook({ subsets: ['latin'], weight: '700', variable: '--font-fraktur', display: 'swap', preload: false });

const description = "A launchpad on pump.fun. Every coin is signed with a post-quantum key, and its creator's tokens can be sealed in a cavity no elliptic curve can open.";
export const metadata: Metadata = {
  metadataBase: new URL(publicConfig.siteUrl),
  title: { default: 'Planck.fun', template: '%s — Planck.fun' }, description,
  openGraph: { title: 'Energy comes in quanta. So do beginnings.', description, siteName: 'Planck.fun', type: 'website', images: ['/og.png'] },
  icons: { icon: [{ url: '/icon.svg', type: 'image/svg+xml' }, { url: '/favicon.ico', sizes: 'any' }, { url: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { url: '/icon-512.png', sizes: '512x512', type: 'image/png' }], apple: '/apple-touch-icon.png' },
  twitter: { card: 'summary_large_image', images: ['/og.png'] },
};
export const viewport: Viewport = { themeColor: '#ECE5D3', width: 'device-width', initialScale: 1 };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable} ${mono.variable} ${fraktur.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <Header />
        <main id="main">{children}</main>
        <Footer />
        <div className="vignette" aria-hidden="true" />
        <div className="grain" aria-hidden="true" />
        <WalletRootLoader />
      </body>
    </html>
  );
}
