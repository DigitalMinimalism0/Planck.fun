'use client';
import { useState, type ReactNode } from 'react';
import { IconCheck, IconCopy } from '@/components/icons';

export function Measuring({ children = 'Loading…' }: { children?: ReactNode }) { return <p className="measuring" role="status"><span>{children}</span></p>; }

export function Failed({ title = 'That didn’t work.', detail, retry, retryLabel = 'Try again' }: { title?: string; detail?: string | null; retry?: () => void; retryLabel?: string }) {
  return (
    <div className="note note--bad" role="alert">
      <p><b>{title}</b></p>
      {detail && <p className="break">{detail}</p>}
      {retry && <button type="button" className="btn btn--small" style={{ marginTop: 10 }} onClick={retry}>{retryLabel}</button>}
    </div>
  );
}

/** Text that copies itself. */
export function Copy({ text, show, label }: { text: string; show?: ReactNode; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="copy" title="Copy" onClick={() => { void navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1400); }); }}>
      <span>{show ?? text}</span>{label && <span className="sr-only">, copy {label}</span>}{done ? <IconCheck size={15} /> : <IconCopy size={15} />}{done && <span className="copied" role="status">Copied</span>}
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
