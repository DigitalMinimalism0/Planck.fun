import type { CSSProperties } from 'react';
import { IconCheck, IconLock } from '@/components/icons';

/** Market cap over the last day: a line with dots under it. */
export function Spark({ data, up, w = 240, h = 58 }: { data: number[]; up: boolean; w?: number; h?: number }) {
  const c = up ? 'var(--up)' : 'var(--down)';
  if (data.length < 2) return <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} preserveAspectRatio="none" aria-hidden="true"><path d={`M0 ${h * 0.62}H${w}`} stroke="var(--line-2)" strokeWidth="1.5" strokeDasharray="2 6" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>;
  const lo = Math.min(...data), hi = Math.max(...data), span = hi - lo || 1, f = (n: number) => Math.round(n * 10) / 10;
  const d = data.map((v, i) => `${i ? 'L' : 'M'}${f((i / (data.length - 1)) * w)} ${f(5 + (1 - (v - lo) / span) * (h - 14))}`).join('');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} preserveAspectRatio="none" aria-hidden="true">
      <path d={`${d}L${w} ${h}L0 ${h}Z`} fill={`url(#dots-${up ? 'up' : 'down'})`} />
      <path d={d} fill="none" stroke={c} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Progress to graduation, in twenty whole steps. */
export function Steps({ progress, graduated }: { progress: number | null; graduated: boolean }) {
  const n = graduated ? 20 : Math.floor((progress ?? 0) * 20), pct = Math.round((progress ?? 0) * 100);
  const text = progress === null ? 'Progress could not be read' : graduated ? 'Graduated' : `${pct} percent to graduation`;
  return <div className="lv20" role="img" aria-label={text} data-done={graduated || undefined}>{Array.from({ length: 20 }, (_, i) => <i key={i} style={{ '--i': i } as CSSProperties} className={i < n || (i === 0 && pct > 0) ? 'on' : undefined} />)}</div>;
}

export const Change = ({ v }: { v: number | null }) => (v === null ? null : <span className={`num ${v < 0 ? 'down' : 'up'}`} style={{ fontWeight: 600 }}>{v < 0 ? '−' : '+'}{(Math.abs(v) * 100).toFixed(Math.abs(v) >= 1 ? 0 : 1)}%</span>);
export const SealIcon = () => <svg viewBox="0 0 16 16" width={14} height={14} aria-hidden="true" fill="none" stroke="currentColor"><circle cx="8" cy="8" r="6.6" strokeWidth="1.6" /><circle cx="8" cy="8" r="2" fill="currentColor" stroke="none" /></svg>;
export const Signed = () => <span className="tag tag--blue" title="Signed with a quantum-safe key"><IconCheck size={13} />Signed</span>;
export const Platform = () => <span className="tag tag--blue" title="Launched by the platform">Platform coin</span>;
export const Locked = ({ children = 'Locked' }: { children?: string }) => <span className="tag" title="The creator's first buy went into a vault"><IconLock size={13} />{children}</span>;
