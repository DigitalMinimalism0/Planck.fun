'use client';
import { useState } from 'react';
import type { MeasureStep } from '@/lib/types';
import { IconCheck, IconCross } from '@/components/icons';
import { Copy, Failed, errorText } from '@/components/ui/bits';

const WORD: Record<MeasureStep['status'], string> = { pending: 'waiting', running: 'checking…', ok: 'passed', fail: 'failed', skip: 'does not apply', inconclusive: 'could not check' };

export function Record({ steps }: { steps: MeasureStep[] }) {
  return (
    <ol className="record">
      {steps.map((s) => (
        <li key={s.id} data-status={s.status}>
          <span className="dot">{s.status === 'ok' ? <IconCheck size={14} /> : s.status === 'fail' ? <IconCross size={14} /> : null}</span>
          <span style={{ minWidth: 0 }}><span className="what">{s.label}</span>
            {s.detail && <span className="detail">{s.detail}</span>}
            {s.data && <span className="data"><Copy text={s.data} show={s.data.length > 40 ? `${s.data.slice(0, 20)}…${s.data.slice(-12)}` : s.data} label={s.label} /></span>}
          </span>
          <span className="mark">{WORD[s.status]}</span>
        </li>
      ))}
    </ol>
  );
}

export function verdict(steps: MeasureStep[]): { text: string; note: string; kind: 'ok' | 'warn' | 'bad' } | null {
  if (!steps.length || steps.some((s) => s.status === 'pending' || s.status === 'running')) return null;
  const fails = steps.filter((s) => s.status === 'fail').length, unsure = steps.filter((s) => s.status === 'inconclusive').length;
  if (fails) return { text: 'Not verified', note: `${fails === 1 ? 'One check' : `${fails} checks`} failed. Do not trust this signature.`, kind: 'bad' };
  if (unsure) return { text: 'Partly verified', note: `Nothing failed, but ${unsure === 1 ? 'one check' : `${unsure} checks`} could not be finished.`, kind: 'warn' };
  return { text: 'Verified', note: 'Every check passed, in your own browser.', kind: 'ok' };
}

export function Verdict({ steps }: { steps: MeasureStep[] }) {
  const v = verdict(steps);
  if (!v) return null;
  return <div className={`verdict note--${v.kind}`} data-verdict={v.kind}>{v.kind === 'bad' ? <IconCross size={26} /> : <IconCheck size={26} />}<span>{v.text}<small>{v.note}</small></span></div>;
}

/** Shared by /measure and the coin page: runs the checks and prints them line by line. */
export function useMeasurement() {
  const [steps, setSteps] = useState<MeasureStep[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const run = async (input: string) => {
    setBusy(true); setError(null); setSteps([]);
    try {
      const m = await import('@/lib/client/measure');
      const on = (s: MeasureStep[]) => setSteps(s.map((x) => ({ ...x })));
      await (input.startsWith('h1') && input.length < 40 ? m.measureAddress(input, on) : /^0x/i.test(input.trim()) ? m.measureEvm(input, on) : m.measureMint(input, on));
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return { steps, busy, error, run };
}

export function Verify({ mint }: { mint: string }) {
  const m = useMeasurement();
  return (
    <div className="stack">
      <div className="row"><button type="button" className="btn btn--go" disabled={m.busy} onClick={() => void m.run(mint)}>{m.busy ? 'Checking…' : m.steps.length ? 'Check again' : 'Check it yourself'}</button><span className="dim small">Your browser repeats the whole check. It does not rely on our server.</span></div>
      <div aria-live="polite" className="stack" hidden={!m.steps.length && !m.error}>
        {!m.busy && <Verdict steps={m.steps} />}
        {m.steps.length > 0 && <Record steps={m.steps} />}
        {m.error && <Failed detail={m.error} />}
      </div>
    </div>
  );
}
