'use client';
import { useEffect, useRef, useState } from 'react';
import { Failed } from '@/components/ui/bits';
import { Record, useMeasurement, Verdict } from './Record';

export function MeasureDesk() {
  const [v, setV] = useState(''), [subject, setSubject] = useState(''), m = useMeasurement(), auto = useRef(false);
  const go = (s: string) => { const t = s.trim(); if (!t) return; setSubject(t); void m.run(t); };
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('q');
    if (q && !auto.current) { auto.current = true; setV(q); go(q); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [canPaste, setCanPaste] = useState(false);
  useEffect(() => setCanPaste(!!navigator.clipboard?.readText), []);
  const paste = async () => { try { const t = (await navigator.clipboard.readText()).trim(); const hit = t.match(/[1-9A-HJ-NP-Za-km-z]{32,44}|h1[0-9a-z]{6,60}/)?.[0] ?? t.slice(0, 64); setV(hit); go(hit); } catch { document.getElementById('subject')?.focus(); } };
  return (
    <div className="stack" style={{ gap: 20 }}>
      <form className="card" onSubmit={(e) => { e.preventDefault(); go(v); }}>
        <div className="field">
          <label htmlFor="subject">Coin address or quantum address</label>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <input id="subject" style={{ flex: '1 1 260px', width: 'auto' }} value={v} onChange={(e) => setV(e.target.value)} placeholder="Paste an address that ends in pump, or starts with h1" autoComplete="off" spellCheck={false} maxLength={64} />
            {canPaste && !v && <button type="button" className="btn" style={{ minHeight: 46 }} onClick={() => void paste()}>Paste</button>}
            <button className="btn btn--go" style={{ minHeight: 46 }} disabled={m.busy || !v.trim()}>{m.busy ? 'Checking…' : 'Verify'}</button>
          </div>
        </div>
      </form>
      <div aria-live="polite" className="stack" hidden={!m.steps.length && !m.error}>
        {!m.busy && <Verdict steps={m.steps} />}
        {m.steps.length > 0 && <div className="card">{subject && <p className="hex dim" style={{ margin: '0 0 6px' }}>{subject}</p>}<Record steps={m.steps} /></div>}
        {m.error && <Failed detail={m.error} retry={() => go(subject)} />}
      </div>
    </div>
  );
}
