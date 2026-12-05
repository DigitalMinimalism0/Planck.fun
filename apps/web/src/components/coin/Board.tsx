'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { queryCoins } from '@/app/actions';
import { IconCross, IconGrid, IconList, IconSearch, IconStar } from '@/components/icons';
import { Print } from '@/components/ui/Art';
import { Flash } from '@/components/ui/Flash';
import { useSlide } from '@/components/ui/slide';
import { Failed } from '@/components/ui/bits';
import { CHAIN_LIST, CHAINS, isChain, type ChainId } from '@/lib/chains';
import { useStars } from '@/lib/client/stars';
import type { CoinSort } from '@/lib/types';
import { Star } from './Actions';
import { Ava } from './Ava';
import { CoinCard } from './CoinCard';
import { ChainIcon, ChainTag, Change, Locked, PairIcon, PairTag, Platform, Steps } from './parts';
import { Sig } from './Sig';
import { marketCapText } from './text';
import type { CoinView } from './view';

const SORTS: [CoinSort, string][] = [['newest', 'New'], ['trending', 'Trending'], ['marketcap', 'Market cap'], ['graduating', 'Almost there'], ['graduated', 'Graduated']];

/** What the board already knows, in the order that was asked for. Shown at once, until the server answers. */
function guess(all: Iterable<CoinView>, sort: CoinSort, text: string, chain: ChainId | ''): CoinView[] {
  const t = text.toLowerCase(), cap = (c: CoinView) => c.market?.marketCapUsd ?? -1, rate = (c: CoinView) => (c.market?.marketCap ? cap(c) / c.market.marketCap : 0), heat = (c: CoinView) => (c.volume24h * rate(c)) / 10 + Math.abs(c.change24h ?? 0) * 20 + cap(c) / 1000, far = (c: CoinView) => c.market?.progress ?? -1;
  const list = [...all].filter((c) => (!chain || c.chain === chain) && (!t || [c.name, c.symbol, c.mint].some((s) => s.toLowerCase().includes(t))) && (sort === 'graduated' ? c.market?.graduated : sort === 'graduating' ? c.market && !c.market.graduated && c.market.progress !== null : true));
  return list.sort((a, b) => (sort === 'marketcap' ? cap(b) - cap(a) : sort === 'trending' ? heat(b) - heat(a) : sort === 'graduating' ? far(b) - far(a) : Date.parse(b.createdAt) - Date.parse(a.createdAt)));
}

const useIso = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Cards walk to their new places when the order changes. */
function useWalk(ref: RefObject<HTMLDivElement | null>, coins: CoinView[], list: boolean) {
  const old = useRef(new Map<string, { x: number; y: number }>());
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
  }, [ref, coins, list]);
}

export function Board({ initial }: { initial: CoinView[] }) {
  const [coins, setCoins] = useState(initial), [sort, setSort] = useState<CoinSort>('newest'), [q, setQ] = useState(''), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false), [list, setList] = useState(false);
  const [pair, setPair] = useState(''), [chain, setChain] = useState<ChainId | ''>(''), [only, setOnly] = useState(false), stars = useStars();
  const seq = useRef(0), timer = useRef(0), touched = useRef(false), now = useRef({ sort, q, chain });
  const known = useRef(new Map(initial.map((c) => [c.mint, c]))), [fresh, setFresh] = useState<Set<string>>(new Set()), search = useRef<HTMLInputElement>(null);
  const tabs = useSlide<HTMLDivElement>(), seg = useSlide<HTMLDivElement>(), grid = useRef<HTMLDivElement>(null);
  now.current = { sort, q: q.trim(), chain };
  // the pairs that are on the board right now
  const pairs = useMemo(() => { const m = new Map<string, NonNullable<CoinView['pair']>>(); for (const c of coins) if (c.pair) m.set(c.pair.mint, c.pair); return [...m.values()]; }, [coins]);
  const shown = useMemo(() => coins.filter((c) => (!chain || c.chain === chain) && (pair === '' || (pair === 'SOL' ? c.chain === 'solana' && !c.pair : c.pair?.mint === pair)) && (!only || stars.list.includes(c.mint))), [coins, pair, chain, only, stars.list]);
  useWalk(grid, shown, list);
  useEffect(() => { if (pair && pair !== 'SOL' && !pairs.some((p) => p.mint === pair)) setPair(''); }, [pair, pairs]);

  const load = useCallback((s: CoinSort, text: string, wait = 0, silent = false) => {
    const ch = now.current.chain;
    touched.current = true; const id = ++seq.current; clearTimeout(timer.current); if (!silent) { setBusy(true); setFailed(false); const g = guess(known.current.values(), s, text, ch); if (g.length) setCoins(g); }
    const p = new URLSearchParams(); if (s !== 'newest') p.set('sort', s); if (text) p.set('q', text); if (ch) p.set('chain', ch);
    window.history.replaceState(null, '', p.size ? `?${p}` : window.location.pathname);
    timer.current = window.setTimeout(() => {
      queryCoins(s, text, ch).then((r) => { if (id !== seq.current) return; const born = silent ? r.filter((c) => !known.current.has(c.mint)).map((c) => c.mint) : []; r.forEach((c) => known.current.set(c.mint, c)); if (born.length) { setFresh(new Set(born)); setTimeout(() => setFresh(new Set()), 12_000); } setCoins(r); setBusy(false); setFailed(false); }).catch(() => { if (id === seq.current && !silent) { setFailed(true); setBusy(false); } });
    }, wait);
  }, []);
  // a shared link may carry a sort or a search
  useEffect(() => {
    const p = new URLSearchParams(window.location.search), s = SORTS.find(([k]) => k === p.get('sort'))?.[0] ?? 'newest', text = p.get('q') ?? '', ch = p.get('chain');
    if (isChain(ch)) { setChain(ch); now.current = { ...now.current, chain: ch }; }
    if (s !== 'newest' || text || isChain(ch)) { setSort(s); setQ(text); load(s, text); }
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
  const go = (ch: ChainId | '') => { setChain(ch); setPair(''); now.current = { ...now.current, chain: ch }; load(sort, q.trim()); };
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
          <button type="button" className="only" aria-pressed={only} title="Only the coins you watch" onClick={() => setOnly(!only)}><IconStar size={15} fill={only ? 'currentColor' : 'none'} /><span className="sr-only">Watching</span>{stars.list.length > 0 && <span className="num">{stars.list.length}</span>}</button>
          <div className="seg seg--s" ref={seg} role="group" aria-label="View">
            <button type="button" aria-pressed={!list} aria-label="Cards" onClick={() => view(false)}><IconGrid size={16} /></button><button type="button" aria-pressed={list} aria-label="List" onClick={() => view(true)}><IconList size={16} /></button>
          </div>
        </div>
      </div>
      <div className="pairbar" role="group" aria-label="Chain">
        <button type="button" aria-pressed={chain === ''} onClick={() => go('')}>All chains</button>
        {CHAIN_LIST.map((c) => <button key={c.id} type="button" aria-pressed={chain === c.id} onClick={() => go(c.id)}><ChainIcon chain={c.id} size={20} />{c.name}</button>)}
      </div>
      {pairs.length > 0 && <div className="pairbar" role="group" aria-label="Pair">
        <button type="button" aria-pressed={pair === ''} onClick={() => setPair('')}>All pairs</button>
        <button type="button" aria-pressed={pair === 'SOL'} onClick={() => setPair('SOL')}><PairIcon pair={{ image: '/chains/solana.svg', symbol: 'SOL' }} size={18} />SOL</button>
        {pairs.map((p) => <button key={p.mint} type="button" aria-pressed={pair === p.mint} onClick={() => setPair(p.mint)}><PairIcon pair={p} size={16} />{p.symbol}</button>)}
      </div>}
      {failed ? <div style={{ padding: 16 }}><Failed detail="The list could not be loaded." retry={() => load(sort, q.trim())} /></div> : !shown.length ? (
        only ? <div className="empty"><h3>{stars.list.length ? 'None of your coins is in this list' : 'You are not watching a coin yet'}</h3><p>Press the star on a coin to watch it. Your list stays in this browser, no wallet needed.</p><button type="button" className="btn" onClick={() => setOnly(false)}>Show all coins</button></div>
        : q ? <div className="empty"><h3>No coin matches “{q}”</h3><p>Try the ticker or the mint address.</p><button type="button" className="btn" onClick={() => { setQ(''); load(sort, ''); }}>Clear search</button></div>
          : sort === 'graduated' || sort === 'graduating' ? <div className="empty"><h3>Nothing here yet</h3><p>A coin graduates when its bonding curve is full. It then trades on the open market.</p></div>
            : chain ? <div className="empty"><Print n="lost" w={360} h={210} /><h3>No coins on {CHAINS[chain].name} yet</h3><p>Be the first to launch one.</p><Link href={`/emit?chain=${chain}`} className="btn btn--go btn--big">Launch on {CHAINS[chain].name}</Link></div>
              : <div className="empty"><Print n="lost" w={360} h={210} /><h3>No coins yet. Be the first.</h3><p>You need a wallet, a picture and a name.</p><Link href="/emit" className="btn btn--go btn--big">Launch a coin</Link></div>
      ) : list ? <Table coins={shown} busy={busy} /> : <div className="coins" ref={grid} aria-busy={busy}>{shown.map((c) => <CoinCard key={c.mint} coin={c} fresh={fresh.has(c.mint)} />)}</div>}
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
            <td><span className="nm"><span className="nm-pic" onClick={(e) => e.stopPropagation()}><Ava src={c.imageUrl} digest={c.digest} name="" size={36} /><Star mint={c.mint} name={c.name} /></span><span><Link href={`/coin/${c.mint}`} prefetch={false}><b>{c.name}</b></Link> <ChainTag chain={c.chain} /> <span className="dim">{c.symbol}</span> <PairTag pair={c.pair} /> {c.platform && <Platform />} {c.sealed && <Locked />}</span></span></td>
            <td className="num"><b style={{ fontWeight: 650 }}><Flash value={c.market?.marketCap ?? null}>{marketCapText(c)}</Flash></b></td><td><Change v={c.change24h} /></td>
            <td className="num">{`${c.volume24h ? c.volume24h.toFixed(2) : '0'} ${CHAINS[c.chain].coin}`}</td>
            <td><div style={{ width: 110, marginLeft: 'auto' }}><Steps progress={c.market?.progress ?? null} graduated={c.market?.graduated ?? false} /></div></td>
            <td className="num">{c.age}</td>
            <td>{c.planckAddress ? <div style={{ width: 110, height: 14, marginLeft: 'auto' }}><Sig digest={c.digest} /></div> : '—'}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
