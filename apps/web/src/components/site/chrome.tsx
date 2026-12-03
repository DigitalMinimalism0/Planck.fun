import Link from 'next/link';
import { LogoMark } from '@/components/icons';
import { AccountIsland } from '@/components/islands';
import { LINKS } from '@/lib/links';
import { MenuButton, Nav } from './Nav';

export function Header() {
  return (
    <header className="head">
      <div className="wrap">
        <Link href="/" className="brand"><LogoMark size={28} /><span>Planck.fun</span></Link>
        <Nav />
        <div className="head-right">
          <Link href="/emit" className="btn btn--go cta">Launch a coin</Link>
          <AccountIsland /><MenuButton />
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <p className="h num"><span className="sr-only">h = 6.626 070 15 × 10⁻³⁴ J·s</span><span aria-hidden="true"><em>h</em> = 6.626 070 15 × 10<sup>−34</sup> J{' '}·{' '}s</span></p>
      <div className="foot-row">
        <span>The smallest step in nature. Built on pump.fun and Solana. Coins can lose all their value.</span>
        <nav aria-label="Footer"><Link href="/annalen">How it works</Link><Link href="/annalen#protocol">Protocol</Link><Link href="/annalen#limits">What this does not protect</Link><a href={LINKS.x} target="_blank" rel="noreferrer">X (Twitter)</a><a href={LINKS.github} target="_blank" rel="noreferrer">GitHub</a></nav>
      </div>
    </footer>
  );
}
