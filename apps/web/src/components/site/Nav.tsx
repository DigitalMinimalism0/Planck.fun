'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

const LINKS = [
  ['/', 'Spectrum', 'Spektrum'], ['/emit', 'Emit', 'Aussenden'], ['/hohlraum', 'Hohlraum', 'Hohlraum'], ['/measure', 'Measure', 'Messen'], ['/annalen', 'Annalen', 'Annalen'],
] as const;

export function Nav() {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      {LINKS.map(([href, en, de]) => <Link key={href} href={href} aria-current={path === href || (href === '/' && path.startsWith('/coin')) ? 'page' : undefined}>{en}<small lang="de">{de}</small></Link>)}
    </nav>
  );
}

export function MenuButton() {
  const ref = useRef<HTMLDialogElement>(null), path = usePathname();
  useEffect(() => { ref.current?.close(); }, [path]);
  return (
    <>
      <button type="button" className="menu-btn btn" aria-haspopup="dialog" onClick={() => ref.current?.showModal()}>Menu</button>
      <dialog ref={ref} className="sheet" aria-label="Menu">
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={() => ref.current?.close()}>Close</button></div>
        <ul>{LINKS.map(([href, en, de]) => <li key={href}><Link href={href} onClick={() => ref.current?.close()}>{en}<small lang="de">{de}</small></Link></li>)}</ul>
        <p className="dim" style={{ margin: 0, fontStyle: 'italic' }}>Planck keys and vaults live under Hohlraum.</p>
      </dialog>
    </>
  );
}
