'use client';
import { useState } from 'react';
import type { MeasureStep } from '@/lib/types';
import { Copy, Failed, errorText } from '@/components/ui/bits';

const WORD: Record<MeasureStep['status'], string> = { pending: 'waiting', running: 'Measuring…', ok: 'holds', fail: 'does not hold', skip: 'not applicable', inconclusive: 'inconclusive' };

export function Record({ steps }: { steps: MeasureStep[] }) {
  return (
    <ol className="record">
      {steps.map((s) => (
        <li key={s.id} data-status={s.status}>
          <span><span className="what">{s.label}</span>
            {s.detail && <span className="detail">{s.detail}</span>}
            {s.data && <span className="data"><Copy text={s.data} show={s.data.length > 72 ? `${s.data.slice(0, 40)}…${s.data.slice(-16)}` : s.data} label={s.label} /></span>}
          </span>
          <span className="mark">{WORD[s.status]}</span>
        </li>
      ))}
    </ol>
  );
}

export function verdict(steps: MeasureStep[]): { text: string; bad: boolean } | null {
  if (!steps.length || steps.some((s) => s.status === 'pending' || s.status === 'running')) return null;
  const fails = steps.filter((s) => s.status === 'fail').length, unsure = steps.filter((s) => s.status === 'inconclusive').length;
  if (fails) return { text: fails === 1 ? 'One check does not hold.' : `${fails} checks do not hold.`, bad: true };
  if (unsure) return { text: unsure === 1 ? 'Nothing failed. One check is inconclusive.' : `Nothing failed. ${unsure} checks are inconclusive.`, bad: false };
  return { text: 'Observed.', bad: false };
}

/** Shared by /measure and the coin page: runs a measurement and prints it line by line. */
export function useMeasurement() {
  const [steps, setSteps] = useState<MeasureStep[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const run = async (input: string) => {
    setBusy(true); setError(null); setSteps([]);
    try {
      const m = await import('@/lib/client/measure');
      const on = (s: MeasureStep[]) => setSteps(s.map((x) => ({ ...x })));
      await (input.startsWith('h1') && input.length < 40 ? m.measureAddress(input, on) : m.measureMint(input, on));
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return { steps, busy, error, run };
}

export function Verify({ mint }: { mint: string }) {
  const m = useMeasurement(), v = verdict(m.steps);
  return (
    <section aria-labelledby="verify">
      <h2 id="verify">Verify it yourself</h2>
      <p className="dim" style={{ maxWidth: '32em', margin: '0 0 18px' }}>Your browser fetches the metadata, recomputes the digest and checks the signature. Nothing is taken on our word.</p>
      <button type="button" className="btn" disabled={m.busy} onClick={() => void m.run(mint)}>{m.busy ? 'Measuring…' : m.steps.length ? 'Measure again' : 'Verify this coin'}</button>
      <div aria-live="polite" style={{ marginTop: m.steps.length ? 22 : 0 }}>
        {m.steps.length > 0 && <Record steps={m.steps} />}
        {v && !m.busy && <p className={v.bad ? 'oxide' : undefined} style={{ fontFamily: 'var(--display)', fontStyle: 'italic', fontSize: 40, lineHeight: 1.1, margin: '16px 0 0' }}>{v.text}</p>}
        {m.error && <Failed detail={m.error} />}
      </div>
    </section>
  );
}
