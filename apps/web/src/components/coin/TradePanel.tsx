'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { useTrade } from '@/lib/client/trade';
import { useWalletSummary } from '@/lib/client/wallet';
import { useSlide } from '@/components/ui/slide';
import { Measuring } from '@/components/ui/bits';
import { explorerTx } from '@/components/ui/format';
import { WalletDialog } from '@/components/site/WalletDialog';

const pretty = (s: string) => { const n = Number(s); return Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: n >= 1000 ? 0 : n >= 1 ? 4 : 9 }) : s; };
/** A share of a decimal string, without floating point. */
const part = (s: string, pct: number) => { const [i, f = ''] = s.split('.'), raw = (BigInt(i + f.padEnd(6, '0').slice(0, 6)) * BigInt(pct)) / 100n, t = raw.toString().padStart(7, '0'); return `${t.slice(0, -6)}.${t.slice(-6)}`.replace(/\.?0+$/, ''); };

export default function TradePanel({ mint, symbol, graduated }: { mint: string; symbol: string; graduated: boolean }) {
  const t = useTrade(mint), w = useWalletSummary(), tabs = useSlide<HTMLDivElement>();
  const [side, setSide] = useState<'buy' | 'sell'>('buy'), [amt, setAmt] = useState(''), [quote, setQuote] = useState<string | null>(null), [asking, setAsking] = useState(false), [sig, setSig] = useState<string | null>(null), [dialog, setDialog] = useState(false);
  const ok = Number(amt.replace(',', '.')) > 0, live = t.state?.curve === 'active';
  useEffect(() => {
    setQuote(null); if (!ok || !live) return; let on = true; setAsking(true);
    const id = setTimeout(() => { (side === 'buy' ? t.quoteBuy(amt) : t.quoteSell(amt)).then((q) => on && setQuote(q)).catch(() => {}).finally(() => on && setAsking(false)); }, 350);
    return () => { on = false; clearTimeout(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amt, side, ok, live]);
  if (graduated || t.state?.curve === 'complete') return (
    <div className="stack" style={{ gap: 12 }}><h2 style={{ margin: 0, fontSize: 20 }}>{symbol} has graduated</h2><p style={{ margin: 0 }} className="dim">It now trades on the open market.</p>
      <a className="btn btn--go btn--wide" href={`https://jup.ag/swap/SOL-${mint}`} target="_blank" rel="noreferrer">Trade on Jupiter</a><a className="btn btn--wide" href={`https://swap.pump.fun/?output=${mint}`} target="_blank" rel="noreferrer">Trade on PumpSwap</a></div>
  );
  if (t.state?.curve === 'missing') return <div><h2 style={{ margin: '0 0 6px', fontSize: 20 }}>Trading is not available</h2><p className="dim" style={{ margin: 0 }}>The price could not be read just now. Reload in a moment, or trade on <a className="a" href={`https://pump.fun/coin/${mint}`} target="_blank" rel="noreferrer">pump.fun</a>.</p></div>;
  const go = async (e: FormEvent) => { e.preventDefault(); if (!w.address) { setDialog(true); return; } setSig(null); try { setSig(await (side === 'buy' ? t.buy(amt) : t.sell(amt))); setAmt(''); window.dispatchEvent(new Event('planck:traded')); } catch { /* t.error is shown */ } };
  const tab = (s: 'buy' | 'sell') => { setSide(s); setAmt(''); setSig(null); };
  const bal = t.state?.balance ?? '0', has = Number(bal) > 0;
  return (
    <form onSubmit={(e) => void go(e)} className="stack" style={{ gap: 14 }}>
      <div className="seg" ref={tabs} role="tablist" aria-label="Trade">
        <button type="button" role="tab" aria-selected={side === 'buy'} onClick={() => tab('buy')}>Buy</button>
        <button type="button" role="tab" aria-selected={side === 'sell'} onClick={() => tab('sell')}>Sell</button>
      </div>
      <div className="pay">
        <label htmlFor="t-amt"><span>You pay</span>{side === 'sell' && has && <span className="num">You have {pretty(bal)}</span>}</label>
        <div><input id="t-amt" inputMode="decimal" placeholder="0" value={amt} autoComplete="off" onChange={(e) => setAmt(e.target.value)} /><b>{side === 'buy' ? 'SOL' : symbol}</b></div>
        <div className="quick">{side === 'buy' ? ['0.1', '0.5', '1', '5'].map((v) => <button key={v} type="button" className="num" aria-pressed={amt === v} onClick={() => setAmt(v)}>{v}</button>)
          : [25, 50, 75, 100].map((v) => <button key={v} type="button" className="num" disabled={!has} onClick={() => setAmt(part(bal, v))}>{v === 100 ? 'Max' : `${v}%`}</button>)}</div>
      </div>
      <dl className="dl">
        <div><dt>You get about</dt><dd className="num" style={{ fontWeight: 600 }}>{quote ? `${pretty(quote)} ${side === 'buy' ? symbol : 'SOL'}` : asking && ok ? <Measuring>Checking…</Measuring> : '—'}</dd></div>
        <div><dt>Price may move by up to</dt><dd className="num">{t.slippage}%</dd></div>
        {w.address && has && side === 'buy' && <div><dt>You hold</dt><dd className="num">{pretty(bal)} {symbol}</dd></div>}
      </dl>
      {t.error && <p className="err" role="alert">{t.error}</p>}
      {sig && <p className="note note--ok" role="status">Done. <a className="a" href={explorerTx(sig)} target="_blank" rel="noreferrer">See the transaction</a></p>}
      <button className="btn btn--go btn--big btn--wide" disabled={!t.state || t.busy || (!!w.address && !ok)}>{!t.state ? 'Loading…' : t.busy ? 'Waiting for your wallet…' : !w.address ? 'Connect wallet' : side === 'buy' ? `Buy ${symbol}` : `Sell ${symbol}`}</button>
      <WalletDialog open={dialog && !w.address} onClose={() => setDialog(false)} />
    </form>
  );
}
