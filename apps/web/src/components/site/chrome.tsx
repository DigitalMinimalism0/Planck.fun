import Link from 'next/link';
import type { ReactNode } from 'react';
import { LogoMark } from '@/components/icons';
import { AccountIsland } from '@/components/islands';
import { MenuButton, Nav } from './Nav';

export function Header() {
  return (
    <header className="head">
      <Link href="/" className="brand"><LogoMark size={36} /><span>Planck.fun</span></Link>
      <Nav />
      <div className="head-right"><AccountIsland /><MenuButton /></div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <p className="h"><span className="sr-only">h = 6.626 070 15 × 10⁻³⁴ J·s</span><span aria-hidden="true"><em>h</em> = 6.626 070 15 × 10<sup>−34</sup> J{' '}·{' '}s</span></p>
      <div className="foot-row">
        <span>Exact, since 20 May 2019.</span>
        <nav aria-label="Footer"><Link href="/annalen#protocol">Protocol</Link><Link href="/measure">Measure a coin</Link><Link href="/annalen#limits">What this does not protect</Link></nav>
      </div>
    </footer>
  );
}

export function SealMark({ children = 'Sealed' }: { children?: ReactNode }) {
  return <span className="seal-mark"><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor"><circle cx="8" cy="8" r="6.6" strokeWidth="1.6" /><circle cx="8" cy="8" r="2" fill="currentColor" stroke="none" /></svg>{children}</span>;
}
