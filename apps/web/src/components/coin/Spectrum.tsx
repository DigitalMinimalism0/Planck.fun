'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { queryCoins } from '@/app/actions';
import { Failed } from '@/components/ui/bits';
import type { CoinSort } from '@/lib/types';
import { CoinPlate } from './CoinPlate';
import type { CoinView } from './view';

const SORTS: [CoinSort, string][] = [['newest', 'Newest'], ['marketcap', 'Market cap'], ['graduating', 'Near graduation']];

export function Spectrum({ initial }: { initial: CoinView[] }) {
  const [coins, setCoins] = useState(initial), [sort, setSort] = useState<CoinSort>('newest'), [q, setQ] = useState(''), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const seq = useRef(0), timer = useRef(0), touched = useRef(false);

  const load = useCallback((s: CoinSort, text: string, wait = 0) => {
    touched.current = true; const id = ++seq.current; clearTimeout(timer.current); setBusy(true); setFailed(false);
    const p = new URLSearchParams(); if (s !== 'newest') p.set('sort', s); if (text) p.set('q', text);
    window.history.replaceState(null, '', p.size ? `?${p}` : window.location.pathname);
    timer.current = window.setTimeout(() => {
      queryCoins(s, text).then((r) => { if (id === seq.current) { setCoins(r); setBusy(false); } }).catch(() => { if (id === seq.current) { setFailed(true); setBusy(false); } });
    }, wait);
  }, []);
  // a shared link may carry a sort or a search
  useEffect(() => {
    const p = new URLSearchParams(window.location.search), s = SORTS.find(([k]) => k === p.get('sort'))?.[0] ?? 'newest', text = p.get('q') ?? '';
    if (s !== 'newest' || text) { setSort(s); setQ(text); load(s, text); }
  }, [load]);
  // pages revalidate every 15 s; take fresh props while the visitor has not asked for anything else
  useEffect(() => { if (!touched.current) setCoins(initial); }, [initial]);

  return (
    <>
      <div className="sp-ctl">
        <div className="sorts" role="group" aria-label="Sort">
          {SORTS.map(([k, t]) => <button key={k} type="button" aria-pressed={sort === k} onClick={() => { setSort(k); load(k, q); }}>{t}</button>)}
        </div>
        <label className="search"><span className="sr-only">Search by name, ticker or mint</span>
          <input type="search" value={q} placeholder="Name, ticker or mint" maxLength={80} onChange={(e) => { setQ(e.target.value); load(sort, e.target.value.trim(), 220); }} />
        </label>
      </div>
      {failed ? <Failed detail="The list could not be read." retry={() => load(sort, q)} /> : coins.length ? (
        <div className="plates" aria-busy={busy}>{coins.map((c, i) => <CoinPlate key={c.mint} coin={c} first={i === 0 && !q} />)}</div>
      ) : q ? (
        <div className="empty"><p>No line at that wavelength.</p><button type="button" className="btn" onClick={() => { setQ(''); load(sort, ''); }}>Clear the search</button></div>
      ) : (
        <div className="empty"><p>The cavity is dark. Nothing has been emitted yet.</p><Link href="/emit" className="btn btn--solid">Emit a coin</Link></div>
      )}
    </>
  );
}
