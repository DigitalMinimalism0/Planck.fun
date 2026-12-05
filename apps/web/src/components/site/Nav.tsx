'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { IconMenu } from '@/components/icons';
import { useSlide } from '@/components/ui/slide';

const LINKS = [['/', 'Coins'], ['/emit', 'Launch'], ['/me', 'My coins'], ['/hohlraum', 'Vault'], ['/measure', 'Verify'], ['/annalen', 'How it works']] as const;

export function Nav() {
  const path = usePathname(), ref = useSlide<HTMLElement>(), was = useRef(path);
  // from the second page on, a page comes in; the first one is simply there
  useEffect(() => { if (was.current !== path) { was.current = path; document.documentElement.dataset.moved = '1'; } }, [path]);
  return (
    <nav ref={ref} className="nav" aria-label="Main">
      {LINKS.filter(([href]) => href !== '/emit').map(([href, t]) => <Link key={href} href={href} aria-current={path === href || (href === '/' && path.startsWith('/coin')) ? 'page' : undefined}>{t}</Link>)}
    </nav>
  );
}

export function MenuButton() {
  const ref = useRef<HTMLDialogElement>(null), path = usePathname();
  const close = () => ref.current?.close();
  useEffect(() => { ref.current?.close(); }, [path]);
  return (
    <>
      <button type="button" className="menu-btn btn" aria-haspopup="dialog" aria-label="Menu" onClick={() => ref.current?.showModal()}><IconMenu size={18} /></button>
      <dialog ref={ref} className="sheet" aria-label="Menu">
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={close}>Close</button></div>
        <ul>{LINKS.map(([href, t]) => <li key={href}><Link href={href} onClick={close}>{t}</Link></li>)}</ul>
        <Link href="/emit" className="btn btn--go btn--big btn--wide" onClick={close}>Launch a coin</Link>
      </dialog>
    </>
  );
}
