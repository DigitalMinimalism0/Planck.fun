import type { Metadata, Viewport } from 'next';
import { Host_Grotesk, Instrument_Serif, JetBrains_Mono } from 'next/font/google';
import type { ReactNode } from 'react';
import { WalletRootLoader } from '@/components/islands';
import { Footer, Header } from '@/components/site/chrome';
import { publicConfig } from '@/lib/config';
import './globals.css';
import './brand.css';
import './how.css';
import './motion.css';

const display = Instrument_Serif({ subsets: ['latin'], weight: '400', style: ['normal', 'italic'], variable: '--font-display', display: 'swap' });
const sans = Host_Grotesk({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const mono = JetBrains_Mono({ subsets: ['latin'], weight: '400', variable: '--font-mono', display: 'swap', preload: false });

const description = 'A launchpad on pump.fun. Every coin is signed with a quantum-safe key, and creators can lock their tokens in a vault that a stolen wallet cannot open.';
const title = 'Planck.fun: launch coins with a quantum-safe signature';
export const metadata: Metadata = {
  metadataBase: new URL(publicConfig.siteUrl),
  title: { default: title, template: '%s — Planck.fun' }, description,
  openGraph: { title, description, siteName: 'Planck.fun', type: 'website', images: ['/og.jpg'] },
  icons: { icon: [{ url: '/icon.svg', type: 'image/svg+xml' }, { url: '/favicon.ico', sizes: 'any' }, { url: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { url: '/icon-512.png', sizes: '512x512', type: 'image/png' }], apple: '/apple-touch-icon.png' },
  twitter: { card: 'summary_large_image', images: ['/og.jpg'] },
};
export const viewport: Viewport = { themeColor: '#DEE2E6', width: 'device-width', initialScale: 1 };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        {/* dot patterns used by every small chart */}
        <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true"><defs>
          {([['dots-up', 'var(--up)'], ['dots-down', 'var(--down)']] as const).map(([id, c]) => <pattern key={id} id={id} width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".95" fill={c} opacity=".55" /></pattern>)}
        </defs></svg>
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
