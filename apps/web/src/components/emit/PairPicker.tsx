'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { findPair, usePairs } from '@/lib/client/pairs';
import type { QuotePair } from '@/lib/types';
import { PairIcon } from '@/components/coin/parts';
import { IconCross, IconDown, IconSearch } from '@/components/icons';
import { Measuring } from '@/components/ui/bits';

type Kind = 'all' | 'stock' | 'crypto';
const KINDS: [Kind, string][] = [['all', 'All'], ['stock', 'Stocks'], ['crypto', 'Crypto']];
const price = (p: QuotePair) => (p.priceUsd == null ? '' : p.priceUsd >= 1 ? `$${p.priceUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })}` : `$${Number(p.priceUsd.toPrecision(3))}`);
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** The handful most people want, and everything else behind one button. */
export function PairPicker({ value, onPick }: { value: QuotePair; onPick: (p: QuotePair) => void }) {
  const { pairs, loading } = usePairs(), [open, setOpen] = useState(false);
  const quick = useMemo(() => {
    const top = [...pairs.slice(0, 1), ...pairs.filter((p) => p.symbol === 'USDC').slice(0, 1), ...pairs.filter((p) => p.kind === 'stock').slice(0, 2), ...pairs.filter((p) => p.kind === 'crypto' && p.symbol !== 'USDC').slice(0, 1)];
    return top.some((p) => p.mint === value.mint) ? top : [...top.slice(0, 4), value];
  }, [pairs, value]);
  return (
    <>
      <div className="pairs" role="radiogroup" aria-label="Pair">
        {quick.map((p) => <button key={p.mint} type="button" role="radio" aria-checked={p.mint === value.mint} onClick={() => onPick(p)}><PairIcon pair={p} size={22} />{p.symbol}</button>)}
        <button type="button" className="more" aria-haspopup="dialog" onClick={() => setOpen(true)}>{loading ? 'More' : `${pairs.length} ${pairs.length === 1 ? 'pair' : 'pairs'}`}<IconDown size={15} /></button>
      </div>
      <PairDialog open={open} onClose={() => setOpen(false)} value={value} onPick={(p) => { onPick(p); setOpen(false); }} />
    </>
  );
}

function PairDialog({ open, onClose, value, onPick }: { open: boolean; onClose: () => void; value: QuotePair; onPick: (p: QuotePair) => void }) {
  const ref = useRef<HTMLDialogElement>(null), { pairs, loading, failed } = usePairs();
  const [q, setQ] = useState(''), [kind, setKind] = useState<Kind>('all'), [found, setFound] = useState<{ q: string; pair: QuotePair | null; error: string | null } | null>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) { setQ(''); setKind('all'); d.showModal(); } if (!open && d.open) d.close(); }, [open]);
  const text = q.trim(), low = text.toLowerCase();
  const list = pairs.filter((p) => (kind === 'all' || p.kind === kind) && (!low || p.symbol.toLowerCase().includes(low) || p.name.toLowerCase().includes(low) || p.mint === text));
  const asking = ADDRESS.test(text) && !list.length;
  // a pasted address may be any pump coin
  useEffect(() => {
    if (!asking) return;
    let on = true;
    findPair(text).then((pair) => on && setFound({ q: text, pair, error: null })).catch((e) => on && setFound({ q: text, pair: null, error: e instanceof Error ? e.message : 'Not found.' }));
    return () => { on = false; };
  }, [asking, text]);
  const hit = found?.q === text ? found : null;
  const row = (p: QuotePair) => <li key={p.mint}><button type="button" aria-pressed={p.mint === value.mint} onClick={() => onPick(p)}><PairIcon pair={p} size={32} /><span><b>{p.symbol}</b><small>{p.name}</small></span><span className="num dim">{price(p)}</span></button></li>;
  return (
    <dialog ref={ref} className="dlg dlg--pairs" aria-labelledby="pair-title" onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {open && (
        <>
          <div className="dlg-h"><h2 id="pair-title">Pair your coin with</h2><button type="button" className="x" aria-label="Close" onClick={onClose}><IconCross size={16} /></button></div>
          <label className="search"><IconSearch size={17} /><span className="sr-only">Search pairs</span><input type="search" autoFocus value={q} placeholder="Search, or paste a pump coin address" onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key !== 'Enter') return; e.preventDefault(); const first = list[0] ?? hit?.pair; if (text && first) onPick(first); }} /></label>
          <div className="seg seg--s" role="group" aria-label="Kind">{KINDS.map(([k, t]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{t}</button>)}</div>
          <ul className="pairlist">
            {list.slice(0, 120).map(row)}
            {asking && hit?.pair && row(hit.pair)}
          </ul>
          {asking && !hit && <Measuring>Looking up this address…</Measuring>}
          {asking && hit?.error && <p className="err" role="alert">{hit.error}</p>}
          {!list.length && !asking && <p className="dim" style={{ margin: '8px 0 0' }}>{loading ? 'Loading…' : failed ? 'The list could not be loaded. SOL always works.' : 'Nothing matches.'}</p>}
        </>
      )}
    </dialog>
  );
}
