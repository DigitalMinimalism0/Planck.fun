import Link from 'next/link';
import { AccountIsland } from '@/components/islands';
import { MenuButton, Nav } from './Nav';

/** A cavity in section with one ray leaving it. Drawn inline so the header never waits for a file. */
export function Mark() {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" fill="none" stroke="currentColor">
      <path d="M33.6 16.3A14.2 14.2 0 1 0 33.6 23.7" strokeWidth="3.2" />
      <ellipse cx="19.6" cy="20" rx="12.4" ry="3.6" strokeWidth=".9" />
      <path d="M19.6 20H40" strokeWidth="1.3" stroke="var(--oxide)" />
      <circle cx="19.6" cy="20" r="2" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function Header() {
  return (
    <header className="head">
      <Link href="/" className="brand"><Mark /><span>Planck.fun</span></Link>
      <Nav />
      <div className="head-right"><AccountIsland /><MenuButton /></div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <p className="h"><span className="sr-only">h = 6.626 070 15 × 10⁻³⁴ J·s</span><span aria-hidden="true"><em>h</em> = 6.626 070 15 × 10<sup>−34</sup> J·s</span></p>
      <div className="foot-row">
        <span>Exact, since 20 May 2019.</span>
        <nav aria-label="Footer"><Link href="/annalen#protocol">Protocol</Link><Link href="/measure">Measure a coin</Link><Link href="/annalen#limits">What this does not protect</Link></nav>
      </div>
    </footer>
  );
}

export function SealMark({ children = 'Sealed' }: { children?: React.ReactNode }) {
  return <span className="seal-mark"><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor"><circle cx="8" cy="8" r="6.6" strokeWidth="1.6" /><circle cx="8" cy="8" r="2" fill="currentColor" stroke="none" /></svg>{children}</span>;
}
