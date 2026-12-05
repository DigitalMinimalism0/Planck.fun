'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { compact, explorerAccount, explorerTx, short, usd, age } from '@/components/ui/format';
import { CHAINS, dexUrl, type ChainId } from '@/lib/chains';
import { useSlide } from '@/components/ui/slide';
import type { Trade } from '@/lib/types';
import { useLive, usePainter } from '@/viz/react';
import { chartPainter, RANGES, windowOf, type Point, type Range } from './chart';

interface Data { list: Trade[]; points: Point[]; usd: number | null }
const C = createContext<{ data: Data | null; failed: boolean }>({ data: null, failed: false });
export const TRADED = 'planck:traded';

/** Reads the trades of one coin every ten seconds, and right after the visitor has traded. */
export function MarketProvider({ mint, children }: { mint: string; children: ReactNode }) {
  const [data, setData] = useState<Data | null>(null), [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try { const r = await fetch(`/api/trades/${mint}`); if (!r.ok) throw new Error(); setData((await r.json()) as Data); setFailed(false); } catch { setFailed(true); }
  }, [mint]);
  useEffect(() => {
    void load();
    const t = setInterval(() => { if (!document.hidden) void load(); }, 10_000), soon = () => { [1500, 7000].forEach((ms) => setTimeout(() => void load(), ms)); };
    window.addEventListener(TRADED, soon);
    return () => { clearInterval(t); window.removeEventListener(TRADED, soon); };
  }, [load]);
  const value = useMemo(() => ({ data, failed }), [data, failed]);
  return <C.Provider value={value}>{children}</C.Provider>;
}

export function Chart({ mint, chain, graduated, cap }: { mint: string; chain: ChainId; graduated: boolean; cap: number | null }) {
  const { data, failed } = useContext(C);
  const [range, setRange] = useState<Range>('24H'), [candles, setCandles] = useState(false), [at, setAt] = useState<{ t: number; cap: number } | null>(null), [hover, setHover] = useState<number | null>(null);
  const s1 = useSlide<HTMLDivElement>(), s2 = useSlide<HTMLDivElement>();
  const now = useRef(0); now.current = Math.floor(Date.now() / 1000);
  const rate = data?.usd ?? null;
  const money = useCallback((n: number) => (rate ? usd(n * rate) : `${compact(n)} ${CHAINS[chain].coin}`), [rate, chain]);
  const win = useMemo(() => (data ? windowOf(data.points, range, Math.floor(Date.now() / 1000)) : { pts: [], from: 0, to: 1 }), [data, range]);
  const live = useLive({ ...win, view: `${range}${candles}`, candles, hover, money, onHover: setAt });
  const ref = usePainter(() => chartPainter(() => live.current));
  const first = win.pts[0]?.[1], last = win.pts.at(-1)?.[1] ?? cap, shown = at?.cap ?? last, ch = first && shown ? shown / first - 1 : null;
  const empty = !!data && data.points.length === 0;

  if (graduated) return (
    <section className="card" aria-label="Price chart">
      <div className="chart" style={{ height: 460 }}><iframe title="Price chart on DexScreener" loading="lazy" sandbox="allow-scripts allow-same-origin allow-popups" src={`${dexUrl(mint, chain)}?embed=1&theme=light&trades=0&info=0`} /></div>
      <p className="hint" style={{ marginTop: 10 }}>Does the chart not load? <a className="a" href={dexUrl(mint, chain)} target="_blank" rel="noreferrer">Open it on DexScreener</a>.</p>
    </section>
  );
  return (
    <section className="card" aria-label="Price chart">
      <div className="chart-h">
        <div className="num"><b>{shown != null ? money(shown) : '—'}</b>{ch !== null && Math.abs(ch) > 1e-6 && <span className={ch < 0 ? 'down' : 'up'}>{ch < 0 ? '−' : '+'}{(Math.abs(ch) * 100).toFixed(1)}%</span>} <span className="dim small">{at ? new Date(at.t * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'market cap'}</span></div>
        <div className="row" style={{ gap: 8 }}>
          <div className="seg seg--s" ref={s1} role="group" aria-label="Chart type"><button type="button" aria-pressed={!candles} onClick={() => setCandles(false)}>Line</button><button type="button" aria-pressed={candles} onClick={() => setCandles(true)}>Candles</button></div>
          <div className="seg seg--s" ref={s2} role="group" aria-label="Range">{(Object.keys(RANGES) as Range[]).map((r) => <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}>{r}</button>)}</div>
        </div>
      </div>
      <div className="chart">
        <canvas ref={ref} role="img" aria-label={last != null ? `Market cap chart. Now ${money(last)}.` : 'Market cap chart'}
          onPointerMove={(e) => setHover(e.clientX - e.currentTarget.getBoundingClientRect().left)} onPointerLeave={() => setHover(null)} />
        {(!data || empty) && <p className="none">{failed ? 'The chart could not be loaded. Trying again…' : empty ? 'No trades yet. The chart starts with the first one.' : 'Loading the chart…'}</p>}
      </div>
    </section>
  );
}

const amount = (n: number) => (n >= 1 ? compact(n) : n.toPrecision(2));

export function Trades({ symbol, creator, chain }: { symbol: string; creator: string; chain: ChainId }) {
  const { data, failed } = useContext(C);
  const [, tick] = useState(0), seen = useRef<Set<string> | null>(null), list = data?.list;
  const born = (s: string) => !!seen.current && !seen.current.has(s);
  useEffect(() => { if (list) { const t = setTimeout(() => { seen.current = new Set(list.map((x) => x.signature)); }, seen.current ? 2000 : 0); return () => clearTimeout(t); } }, [list]);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 15_000); return () => clearInterval(t); }, []);
  return (
    <section className="card" aria-labelledby="trades">
      <h2 id="trades">Trades</h2>
      {!data?.list.length ? <p className="dim" style={{ margin: '8px 0 0' }}>{data ? 'No trades yet.' : failed ? 'The trades could not be loaded.' : 'Loading…'}</p> : (
        <div className="trades" tabIndex={0} role="region" aria-label="List of trades">
          <table className="tbl">
            <thead><tr><th scope="col">Type</th><th scope="col">{CHAINS[chain].coin}</th><th scope="col">{symbol}</th><th scope="col">Trader</th><th scope="col">Time</th></tr></thead>
            <tbody>{data.list.map((t) => (
              <tr key={t.signature} data-born={born(t.signature) ? t.side : undefined}>
                <td className={t.side === 'buy' ? 'up' : 'down'} style={{ fontWeight: 600 }}>{t.side === 'buy' ? 'Buy' : 'Sell'}</td>
                <td className="num">{t.amount.toFixed(t.amount < 0.1 ? 4 : 3)}</td><td className="num">{amount(t.tokens)}</td>
                <td><a className="hex" href={explorerAccount(t.trader, chain)} target="_blank" rel="noreferrer">{short(t.trader)}</a>{t.trader === creator && <span className="tag" style={{ marginLeft: 6 }}>Creator</span>}</td>
                <td><a className="dim" href={explorerTx(t.signature, chain)} target="_blank" rel="noreferrer">{age(t.at)}<span className="ago"> ago</span></a></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}
