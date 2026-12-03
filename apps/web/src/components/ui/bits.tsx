'use client';
import { useState, type ReactNode } from 'react';

export function Measuring({ children = 'Measuring…' }: { children?: ReactNode }) { return <p className="measuring" role="status"><span>{children}</span></p>; }

export function Failed({ detail, retry, retryLabel = 'Measure again' }: { detail?: string | null; retry?: () => void; retryLabel?: string }) {
  return (
    <div className="failed" role="alert">
      <h3>The measurement collapsed.</h3>
      {detail && <p className="break" style={{ margin: 0 }}>{detail}</p>}
      {retry && <button type="button" className="btn btn--small" style={{ marginTop: 12 }} onClick={retry}>{retryLabel}</button>}
    </div>
  );
}

/** Text that copies itself. */
export function Copy({ text, show, label }: { text: string; show?: ReactNode; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="copy" aria-label={label ? `Copy ${label}` : undefined} title="Copy" onClick={() => { void navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1400); }); }}>
      {done ? 'copied' : show ?? text}
    </button>
  );
}

export function errorText(e: unknown): string { return e instanceof Error ? e.message : typeof e === 'string' ? e : 'Unknown error.'; }

/** Runs one async action and keeps its state. */
export function useAction() {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [done, setDone] = useState<string | null>(null);
  const run = async <T,>(f: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true); setError(null); setDone(null);
    try { const r = await f(); setDone(typeof r === 'string' ? r : 'done'); return r; } catch (e) { setError(errorText(e)); return undefined; } finally { setBusy(false); }
  };
  return { busy, error, done, run, clear: () => { setError(null); setDone(null); } };
}
