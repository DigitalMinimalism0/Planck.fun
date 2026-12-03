'use client';
import { useEffect, useRef, useState } from 'react';
import { Failed } from '@/components/ui/bits';
import { Record, useMeasurement, verdict } from './Record';

export function MeasureDesk() {
  const [v, setV] = useState(''), [subject, setSubject] = useState(''), m = useMeasurement(), auto = useRef(false);
  const go = (s: string) => { const t = s.trim(); if (!t) return; setSubject(t); void m.run(t); };
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('q');
    if (q && !auto.current) { auto.current = true; setV(q); go(q); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const end = verdict(m.steps);
  return (
    <div>
      <form className="slip" onSubmit={(e) => { e.preventDefault(); go(v); }}>
        <div className="field">
          <label htmlFor="subject">Mint, or Planck address</label>
          <input id="subject" className="is-mono" value={v} onChange={(e) => setV(e.target.value)} placeholder="…pump  or  h1…" autoComplete="off" spellCheck={false} maxLength={64} />
        </div>
        <div className="row" style={{ marginTop: 22 }}><button className="btn btn--solid" disabled={m.busy || !v.trim()}>{m.busy ? 'Measuring…' : 'Measure'}</button></div>
      </form>
      <div aria-live="polite" style={{ marginTop: 46 }}>
        {subject && (m.steps.length > 0 || m.error) && <p className="hex" style={{ margin: '0 0 10px' }}>{subject}</p>}
        {m.steps.length > 0 && <Record steps={m.steps} />}
        {end && !m.busy && <p className={end.bad ? 'oxide' : undefined} style={{ fontFamily: 'var(--display)', fontStyle: 'italic', fontSize: 'clamp(44px, 5vw, 78px)', lineHeight: 1, letterSpacing: '-.02em', margin: '26px 0 0' }}>{end.text}</p>}
        {m.error && <Failed detail={m.error} retry={() => go(subject)} />}
      </div>
    </div>
  );
}
