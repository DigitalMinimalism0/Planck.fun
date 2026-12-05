'use client';
import { useEffect, useRef, useState } from 'react';
import { Failed } from '@/components/ui/bits';
import { Ava } from '@/components/coin/Ava';
import { ChainIcon } from '@/components/coin/parts';
import type { ChainId } from '@/lib/chains';
import { Record, useMeasurement, Verdict } from './Record';

/** A signed coin from this site, offered to visitors who have no address at hand. */
export interface Example { mint: string; name: string; symbol: string; chain: ChainId; image: string; digest: string }

export function MeasureDesk({ examples = [] }: { examples?: Example[] }) {
  const [v, setV] = useState(''), [subject, setSubject] = useState(''), m = useMeasurement(), auto = useRef(false);
  const go = (s: string) => { const t = s.trim(); if (!t) return; setSubject(t); void m.run(t); };
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('q');
    if (q && !auto.current) { auto.current = true; setV(q); go(q); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [canPaste, setCanPaste] = useState(false);
  useEffect(() => setCanPaste(!!navigator.clipboard?.readText), []);
  const paste = async () => { try { const t = (await navigator.clipboard.readText()).trim(); const hit = t.match(/0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44}|h1[0-9a-z]{6,60}/)?.[0] ?? t.slice(0, 64); setV(hit); go(hit); } catch { document.getElementById('subject')?.focus(); } };
  return (
    <div className="stack">
      <form className="card" onSubmit={(e) => { e.preventDefault(); go(v); }}>
        <div className="field">
          <label htmlFor="subject">Coin address or quantum address</label>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <input id="subject" style={{ flex: '1 1 260px', width: 'auto' }} value={v} onChange={(e) => setV(e.target.value)} placeholder="Paste an address that ends in pump, or starts with 0x or h1" autoComplete="off" spellCheck={false} maxLength={64} />
            {canPaste && !v && <button type="button" className="btn" style={{ minHeight: 44 }} onClick={() => void paste()}>Paste</button>}
            <button className="btn btn--go" style={{ minHeight: 44 }} disabled={m.busy || !v.trim()}>{m.busy ? 'Checking…' : 'Verify'}</button>
          </div>
        </div>
        {examples.length > 0 && <div className="tryone">
          <span className="dim small">No address at hand? Try one:</span>
          {examples.map((x) => <button key={x.mint} type="button" disabled={m.busy} aria-pressed={subject === x.mint} onClick={() => { setV(x.mint); go(x.mint); }}>
            <Ava src={x.image} digest={x.digest} name={x.name} size={28} /><span><b>{x.name}</b><small>{x.symbol}</small></span><ChainIcon chain={x.chain} />
          </button>)}
        </div>}
      </form>
      <div aria-live="polite" className="stack" hidden={!m.steps.length && !m.error}>
        {!m.busy && <Verdict steps={m.steps} />}
        {m.steps.length > 0 && <div className="card">{subject && <p className="hex dim" style={{ margin: '0 0 6px' }}>{subject}</p>}<Record steps={m.steps} /></div>}
        {m.error && <Failed detail={m.error} retry={() => go(subject)} />}
      </div>
    </div>
  );
}
