import Link from 'next/link';
import { LogoMark } from '@/components/icons';
import { AccountIsland } from '@/components/islands';
import { LINKS } from '@/lib/links';
import { MenuButton, Nav } from './Nav';

export const Brand = () => <Link href="/" className="brand"><LogoMark size={30} /><span>Planck</span></Link>;

export function Header() {
  return (
    <header className="head">
      <div className="wrap">
        <Brand />
        <Nav />
        <div className="head-right">
          <Link href="/emit" className="btn btn--go cta">Launch</Link>
          <AccountIsland /><MenuButton />
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="foot"><div className="wrap">
      <div className="foot-a">
        <span className="brand"><LogoMark size={30} /><span>Planck</span></span>
        <p>A launchpad for Solana, BNB Chain and Robinhood Chain. Coins can lose all their value.</p>
        <p className="num h"><span className="sr-only">h = 6.626 070 15 × 10⁻³⁴ J·s</span><span aria-hidden="true">h = 6.626 070 15 × 10<sup>−34</sup> J·s</span></p>
      </div>
      <nav aria-label="Footer">
        <div><Link href="/">Coins</Link><Link href="/emit">Launch</Link><Link href="/me">My coins</Link></div>
        <div><Link href="/hohlraum">Vault</Link><Link href="/measure">Verify</Link><Link href="/annalen">How it works</Link></div>
        <div><Link href="/annalen#protocol">Protocol</Link><Link href="/annalen#limits">Limits</Link></div>
        <div><a href={LINKS.x} target="_blank" rel="noreferrer">X</a><a href={LINKS.github} target="_blank" rel="noreferrer">GitHub</a></div>
      </nav>
    </div></footer>
  );
}
