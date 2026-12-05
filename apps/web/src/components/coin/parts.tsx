import type { CSSProperties } from 'react';
import { IconCheck, IconLock } from '@/components/icons';
import { CHAINS, type ChainId } from '@/lib/chains';
import type { Pair } from '@/lib/types';
import { PairIcon } from './PairIcon';

export { PairIcon };

/** Market cap over the last day. */
export function Spark({ data, up, w = 96, h = 30 }: { data: number[]; up: boolean; w?: number; h?: number }) {
  const c = up ? 'var(--up)' : 'var(--down)';
  if (data.length < 2) return null;
  const lo = Math.min(...data), hi = Math.max(...data), span = hi - lo || 1, f = (n: number) => Math.round(n * 10) / 10;
  const d = data.map((v, i) => `${i ? 'L' : 'M'}${f((i / (data.length - 1)) * w)} ${f(3 + (1 - (v - lo) / span) * (h - 6))}`).join('');
  return <svg className="sparkl" viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true"><path d={d} fill="none" stroke={c} strokeWidth="1.6" strokeLinejoin="round" /></svg>;
}

/**
 * A chain's own mark, shown as its owner publishes it: not cropped, not recoloured, never smaller than 20 px
 * (the smallest size Robinhood allows for its symbol).
 */
export const ChainIcon = ({ chain, size = 20 }: { chain: ChainId; size?: number }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img className="chainicon" src={CHAINS[chain].icon} alt="" width={Math.max(20, size)} height={Math.max(20, size)} />
);

/** Which chain a coin lives on. */
export const ChainTag = ({ chain, text }: { chain: ChainId; text?: boolean }) => {
  const c = CHAINS[chain];
  return <span className="chaintag" title={`${c.name}, launched on ${c.pad}`}><ChainIcon chain={chain} />{text ? c.name : <span className="sr-only">{c.name}</span>}</span>;
};

/** Progress to graduation, in whole steps. */
export function Steps({ progress, graduated, n: total = 24 }: { progress: number | null; graduated: boolean; n?: number }) {
  const n = graduated ? total : Math.floor((progress ?? 0) * total), pct = Math.round((progress ?? 0) * 100);
  const text = progress === null ? 'Progress could not be read' : graduated ? 'Graduated' : `${pct} percent to graduation`;
  return <div className="lv" role="img" aria-label={text} data-done={graduated || undefined}>{Array.from({ length: total }, (_, i) => <i key={i} style={{ '--i': i } as CSSProperties} className={i < n || (i === 0 && pct > 0) ? 'on' : undefined} />)}</div>;
}

export const Change = ({ v }: { v: number | null }) => (v === null ? null : <span className={`num chg ${v < 0 ? 'down' : 'up'}`}>{v < 0 ? '−' : '+'}{(Math.abs(v) * 100).toFixed(Math.abs(v) >= 1 ? 0 : 1)}%</span>);
export const Signed = () => <span className="tag tag--blue" title="Signed with a quantum-safe key"><IconCheck size={12} />Signed</span>;
export const Platform = () => <span className="tag tag--blue" title="Launched by the platform">Platform coin</span>;
export const Locked = ({ children = 'Locked' }: { children?: string }) => <span className="tag" title="The creator's first buy went into a vault"><IconLock size={12} />{children}</span>;

/** What a coin is paired with. The native coin of its chain is the normal case and needs no words. */
export const PairTag = ({ pair }: { pair: Pair | null }) => (pair ? <span className="pairtag" title={`Paired with ${pair.name}`}><PairIcon pair={pair} size={14} />{pair.symbol}</span> : null);
