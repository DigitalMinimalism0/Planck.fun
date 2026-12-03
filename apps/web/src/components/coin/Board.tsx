'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { queryCoins } from '@/app/actions';
import { IconCross, IconGrid, IconList, IconSearch } from '@/components/icons';
import { Flash } from '@/components/ui/Flash';
import { useSlide } from '@/components/ui/slide';
import { Failed } from '@/components/ui/bits';
import type { CoinSort } from '@/lib/types';
import { SpectralSignature } from '@/viz/SpectralSignature';
import { Ava } from './Ava';
import { CoinCard } from './CoinCard';
import { Change, Locked, Platform, Steps } from './parts';
import { marketCapText } from './text';
import type { CoinView } from './view';

const SORTS: [CoinSort, string][] = [['newest', 'New'], ['trending', 'Trending'], ['marketcap', 'Market cap'], ['graduating', 'Near graduation'], ['graduated', 'Graduated']];

const useIso = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Cards walk to their new places when the order changes. */
function useWalk(coins: CoinView[], list: boolean) {
  const ref = useRef<HTMLDivElement>(null), old = useRef(new Map<string, { x: number; y: number }>());
  useIso(() => {
    const box = ref.current; if (!box) { old.current.clear(); return; }
    const b = box.getBoundingClientRect(), was = old.current, now = new Map<string, { x: number; y: number }>(), quiet = matchMedia('(prefers-reduced-motion: reduce)').matches || !was.size;
    for (const el of box.querySelectorAll<HTMLElement>(':scope > [data-mint]')) {
      const r = el.getBoundingClientRect(), p = { x: r.left - b.left, y: r.top - b.top }, k = el.dataset.mint!, o = was.get(k); now.set(k, p);
      if (quiet || r.top > innerHeight + 300 || r.bottom < -300) continue;
      if (!o) el.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'steps(8)' });
      else if (Math.abs(o.x - p.x) + Math.abs(o.y - p.y) > 2) el.animate([{ transform: `translate(${o.x - p.x}px, ${o.y - p.y}px)`, zIndex: 2 }, { transform: 'none', zIndex: 2 }], { duration: 480, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    }
    old.current = now;
  }, [coins, list]);
  return ref;
}

export function Board({ initial }: { initial: CoinView[] }) {
  const [coins, setCoins] = useState(initial), [sort, setSort] = useState<CoinSort>('newest'), [q, setQ] = useState(''), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false), [list, setList] = useState(false);
  const seq = useRef(0), timer = useRef(0), touched = useRef(false), now = useRef({ sort, q });
  const known = useRef(new Set(initial.map((c) => c.mint))), [fresh, setFresh] = useState<Set<string>>(new Set()), search = useRef<HTMLInputElement>(null);
  const tabs = useSlide<HTMLDivElement>(), seg = useSlide<HTMLDivElement>(), grid = useWalk(coins, list);
  now.current = { sort, q: q.trim() };

  const load = useCallback((s: CoinSort, text: string, wait = 0, silent = false) => {
    touched.current = true; const id = ++seq.current; clearTimeout(timer.current); if (!silent) { setBusy(true); setFailed(false); }
    const p = new URLSearchParams(); if (s !== 'newest') p.set('sort', s); if (text) p.set('q', text);
    window.history.replaceState(null, '', p.size ? `?${p}` : window.location.pathname);
    timer.current = window.setTimeout(() => {
      queryCoins(s, text).then((r) => { if (id !== seq.current) return; const born = silent ? r.filter((c) => !known.current.has(c.mint)).map((c) => c.mint) : []; r.forEach((c) => known.current.add(c.mint)); if (born.length) { setFresh(new Set(born)); setTimeout(() => setFresh(new Set()), 12_000); } setCoins(r); setBusy(false); setFailed(false); }).catch(() => { if (id === seq.current && !silent) { setFailed(true); setBusy(false); } });
    }, wait);
  }, []);
  // a shared link may carry a sort or a search
  useEffect(() => {
    const p = new URLSearchParams(window.location.search), s = SORTS.find(([k]) => k === p.get('sort'))?.[0] ?? 'newest', text = p.get('q') ?? '';
    if (s !== 'newest' || text) { setSort(s); setQ(text); load(s, text); }
    try { setList(localStorage.getItem('planck:list') === '1'); } catch { /* private mode */ }
  }, [load]);
  useEffect(() => { if (!touched.current) setCoins(initial); }, [initial]);
  // prices move by themselves
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) load(now.current.sort, now.current.q, 0, true); }, 20_000); return () => clearInterval(t); }, [load]);
  // "/" goes to the search field, as on most boards
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest('input, textarea, select, [contenteditable], dialog')) return; e.preventDefault(); search.current?.focus(); search.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, []);
  const clear = () => { setQ(''); load(sort, ''); search.current?.focus(); };
  const view = (v: boolean) => { setList(v); try { localStorage.setItem('planck:list', v ? '1' : '0'); } catch { /* private mode */ } };

  return (
    <>
      <div className="ctl" data-busy={busy || undefined}>
        <div className="tabs" ref={tabs} role="group" aria-label="Sort">
          {SORTS.map(([k, t]) => <button key={k} type="button" aria-pressed={sort === k} onClick={() => { setSort(k); load(k, q.trim()); }}>{t}</button>)}
        </div>
        <div className="right">
          <label className="search"><IconSearch size={17} /><span className="sr-only">Search by name, ticker or mint address</span>
            <input ref={search} type="search" value={q} placeholder="Search coins" maxLength={80} onChange={(e) => { setQ(e.target.value); load(sort, e.target.value.trim(), 220); }} onKeyDown={(e) => { if (e.key === 'Escape') { if (q) clear(); else e.currentTarget.blur(); } }} />
            {q ? <button type="button" className="wipe" aria-label="Clear search" onClick={clear}><IconCross size={14} /></button> : <kbd aria-hidden="true">/</kbd>}
          </label>
          <div className="seg seg--s" ref={seg} role="group" aria-label="View">
            <button type="button" aria-pressed={!list} aria-label="Cards" onClick={() => view(false)}><IconGrid size={16} /></button><button type="button" aria-pressed={list} aria-label="List" onClick={() => view(true)}><IconList size={16} /></button>
          </div>
        </div>
      </div>
      {failed ? <div style={{ paddingTop: 16 }}><Failed detail="The list could not be loaded." retry={() => load(sort, q.trim())} /></div> : !coins.length ? (
        q ? <div className="empty"><h3>No coin matches “{q}”</h3><p>Try the ticker or the mint address.</p><button type="button" className="btn" onClick={() => { setQ(''); load(sort, ''); }}>Clear search</button></div>
          : sort === 'graduated' || sort === 'graduating' ? <div className="empty"><h3>Nothing here yet</h3><p>A coin graduates when its bonding curve is full. It then trades on the open market.</p></div>
            : <div className="empty"><h3>Be the first to launch</h3><p>You need an image, a name and about two minutes.</p><Link href="/emit" className="btn btn--go btn--big">Launch a coin</Link></div>
      ) : list ? <Table coins={coins} busy={busy} /> : <div className="plates" ref={grid} aria-busy={busy}>{coins.map((c) => <CoinCard key={c.mint} coin={c} fresh={fresh.has(c.mint)} />)}</div>}
    </>
  );
}

function Table({ coins, busy }: { coins: CoinView[]; busy: boolean }) {
  const r = useRouter();
  return (
    <div className="list" aria-busy={busy} tabIndex={0} role="region" aria-label="Coins">
      <table>
        <thead><tr><th scope="col">Coin</th><th scope="col">Market cap</th><th scope="col">24 h</th><th scope="col">Volume 24 h</th><th scope="col">Progress</th><th scope="col">Age</th><th scope="col">Signature</th></tr></thead>
        <tbody>{coins.map((c) => (
          <tr key={c.mint} style={{ cursor: 'pointer' }} onClick={() => r.push(`/coin/${c.mint}`)}>
            <td><span className="nm"><Ava src={c.imageUrl} digest={c.digest} name="" size={36} /><span><Link href={`/coin/${c.mint}`} prefetch={false}><b>{c.name}</b></Link> <span className="dim">{c.symbol}</span> {c.platform && <Platform />} {c.sealed && <Locked />}</span></span></td>
            <td className="num"><b style={{ fontWeight: 650 }}><Flash value={c.market?.marketCapSol ?? null}>{marketCapText(c)}</Flash></b></td><td><Change v={c.change24h} /></td>
            <td className="num">{c.volume24hSol ? `${c.volume24hSol.toFixed(2)} SOL` : '0 SOL'}</td>
            <td><div style={{ width: 120, marginLeft: 'auto' }}><Steps progress={c.market?.progress ?? null} graduated={c.market?.graduated ?? false} /></div></td>
            <td className="num">{c.age}</td>
            <td>{c.planckAddress ? <div className="spectrum" style={{ width: 110, height: 20, marginLeft: 'auto', borderRadius: 4 }}><SpectralSignature digest={c.digest} lines={c.lines} quiet /></div> : '—'}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
