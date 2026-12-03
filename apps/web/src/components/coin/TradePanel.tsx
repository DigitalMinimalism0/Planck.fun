'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { useTrade } from '@/lib/client/trade';
import { useWalletSummary } from '@/lib/client/wallet';
import { Measuring } from '@/components/ui/bits';
import { explorerTx } from '@/components/ui/format';
import { WalletDialog } from '@/components/site/WalletDialog';

const pretty = (s: string) => { const n = Number(s); return Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: n >= 1000 ? 0 : n >= 1 ? 4 : 9 }) : s; };

export function MarketLinks({ mint }: { mint: string }) {
  return <div className="row"><a className="btn" href={`https://swap.pump.fun/?output=${mint}`} target="_blank" rel="noreferrer">PumpSwap</a><a className="btn" href={`https://jup.ag/swap/SOL-${mint}`} target="_blank" rel="noreferrer">Jupiter</a></div>;
}

export default function TradePanel({ mint, symbol, graduated }: { mint: string; symbol: string; graduated: boolean }) {
  const t = useTrade(mint), w = useWalletSummary();
  const [side, setSide] = useState<'buy' | 'sell'>('buy'), [amt, setAmt] = useState(''), [quote, setQuote] = useState<string | null>(null), [asking, setAsking] = useState(false), [sig, setSig] = useState<string | null>(null), [dialog, setDialog] = useState(false);
  const ok = Number(amt.replace(',', '.')) > 0, live = t.state?.curve === 'active';
  useEffect(() => {
    setQuote(null); if (!ok || !live) return; let on = true; setAsking(true);
    const id = setTimeout(() => { (side === 'buy' ? t.quoteBuy(amt) : t.quoteSell(amt)).then((q) => on && setQuote(q)).catch(() => {}).finally(() => on && setAsking(false)); }, 350);
    return () => { on = false; clearTimeout(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amt, side, ok, live]);
  if (graduated || t.state?.curve === 'complete') return <div><h2>Graduated</h2><p style={{ margin: '0 0 18px' }}>The bonding curve is complete. {symbol} now trades on the open market.</p><MarketLinks mint={mint} /></div>;
  if (!t.state) return <Measuring>Reading the curve…</Measuring>;
  if (t.state.curve === 'missing') return <div><h2>Trade</h2><p style={{ margin: 0 }}>The bonding curve could not be read. The coin may be too new, or the network may be slow. You can also trade on <a href={`https://pump.fun/coin/${mint}`} target="_blank" rel="noreferrer">pump.fun</a>.</p></div>;
  const go = async (e: FormEvent) => { e.preventDefault(); if (!w.address) { setDialog(true); return; } setSig(null); try { setSig(await (side === 'buy' ? t.buy(amt) : t.sell(amt))); setAmt(''); } catch { /* t.error is shown */ } };
  const tab = (s: 'buy' | 'sell') => { setSide(s); setAmt(''); setSig(null); };
  return (
    <form onSubmit={(e) => void go(e)}>
      <div className="tabs" role="tablist" aria-label="Trade">
        <button type="button" role="tab" aria-selected={side === 'buy'} onClick={() => tab('buy')}>Buy</button>
        <button type="button" role="tab" aria-selected={side === 'sell'} onClick={() => tab('sell')}>Sell</button>
      </div>
      <div className="field"><label htmlFor="t-amt">{side === 'buy' ? 'You pay, in SOL' : `You sell, in ${symbol}`}{side === 'sell' && Number(t.state.balance) > 0 && <button type="button" className="link" onClick={() => setAmt(t.state!.balance)}>all {pretty(t.state.balance)}</button>}</label>
        <input id="t-amt" inputMode="decimal" placeholder="0.0" value={amt} autoComplete="off" onChange={(e) => setAmt(e.target.value)} /></div>
      {side === 'buy' && <div className="quick">{['0.1', '0.5', '1', '5'].map((v) => <button key={v} type="button" className="link num" onClick={() => setAmt(v)}>{v}</button>)}</div>}
      <dl className="dl" style={{ marginTop: 6 }}>
        <div><dt>You receive, about</dt><dd className="num">{quote ? `${pretty(quote)} ${side === 'buy' ? symbol : 'SOL'}` : asking && ok ? 'Measuring…' : '—'}</dd></div>
        <div><dt>Slippage limit</dt><dd className="num">{t.slippage} %</dd></div>
        {w.address && <div><dt>You hold</dt><dd className="num">{pretty(t.state.balance)} {symbol}</dd></div>}
      </dl>
      {t.error && <p className="err" role="alert">{t.error}</p>}
      {sig && <p className="hint" role="status">Observed. <a href={explorerTx(sig)} target="_blank" rel="noreferrer">See the transaction</a></p>}
      <button className="btn btn--solid btn--wide" style={{ marginTop: 18 }} disabled={t.busy || (!!w.address && !ok)}>{t.busy ? 'Waiting…' : !w.address ? 'Connect Wallet' : side === 'buy' ? `Buy ${symbol}` : `Sell ${symbol}`}</button>
      <WalletDialog open={dialog && !w.address} onClose={() => setDialog(false)} />
    </form>
  );
}
