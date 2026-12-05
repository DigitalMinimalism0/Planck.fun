'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { SLIPPAGES, useTrade } from '@/lib/client/trade';
import { useTradeEvm } from '@/lib/client/trade-evm';
import { CHAINS, isEvmChain, padCoinUrl, type ChainId, type EvmChain } from '@/lib/chains';
import { useWallets } from '@/components/site/Account';
import { useSlide } from '@/components/ui/slide';
import { Measuring } from '@/components/ui/bits';
import { explorerTx } from '@/components/ui/format';
import { WalletDialog } from '@/components/site/WalletDialog';

const pretty = (s: string) => { const n = Number(s); return Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: n >= 1000 ? 0 : n >= 1 ? 4 : 9 }) : s; };
/** A share of a decimal string, without floating point. */
const part = (s: string, pct: number) => { const [i, f = ''] = s.split('.'), n = Math.max(6, f.length), raw = (BigInt(i + f.padEnd(n, '0')) * BigInt(pct)) / 100n, t = raw.toString().padStart(n + 1, '0'); return `${t.slice(0, -n)}.${t.slice(-n)}`.replace(/\.?0+$/, ''); };

const QUICK: Record<ChainId, string[]> = { solana: ['0.1', '0.5', '1', '3'], bsc: ['0.02', '0.1', '0.5', '1'], robinhood: ['0.01', '0.05', '0.1', '0.5'] };
interface Props { mint: string; symbol: string; chain: ChainId }
export default function TradePanel(p: Props) { return isEvmChain(p.chain) ? <Evm {...p} chain={p.chain} /> : <Sol {...p} />; }
const Sol = (p: Props) => <Panel {...p} t={useTrade(p.mint)} />;
const Evm = (p: Props & { chain: EvmChain }) => <Panel {...p} t={useTradeEvm(p.chain, p.mint)} />;

function Panel({ mint, symbol, chain, t }: Props & { t: ReturnType<typeof useTrade> }) {
  const all = useWallets(), need = chain === 'solana' ? 'solana' as const : 'evm' as const, me = all[need], i = CHAINS[chain], unit = i.coin, tabs = useSlide<HTMLDivElement>();
  const [side, setSide] = useState<'buy' | 'sell'>('buy'), [amt, setAmt] = useState(''), [quote, setQuote] = useState<string | null>(null), [qerr, setQerr] = useState<string | null>(null), [asking, setAsking] = useState(false), [sig, setSig] = useState<string | null>(null), [dialog, setDialog] = useState(false);
  const ok = Number(amt.replace(',', '.')) > 0, live = !!t.state && t.state.via !== 'none';
  useEffect(() => {
    setQuote(null); setQerr(null); if (!ok || !live) return; let on = true; setAsking(true);
    const id = setTimeout(() => { (side === 'buy' ? t.quoteBuy(amt) : t.quoteSell(amt)).then((q) => on && setQuote(q)).catch((x) => on && setQerr(x instanceof Error ? x.message : null)).finally(() => on && setAsking(false)); }, 350);
    return () => { on = false; clearTimeout(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [amt, side, ok, live, t.slippage]);
  if (t.state?.via === 'none') return <div><h2>Trading is not available</h2><p className="dim" style={{ margin: 0 }}>The price could not be read just now. Reload in a moment, or trade on <a className="a" href={padCoinUrl(mint, chain)} target="_blank" rel="noreferrer">{i.pad}</a>.</p></div>;
  const go = async (e: FormEvent) => { e.preventDefault(); if (!me) { setDialog(true); return; } setSig(null); try { setSig(await (side === 'buy' ? t.buy(amt) : t.sell(amt))); setAmt(''); window.dispatchEvent(new Event('planck:traded')); } catch { /* t.error is shown */ } };
  const tab = (s: 'buy' | 'sell') => { setSide(s); setAmt(''); setSig(null); };
  const bal = t.state?.balance ?? '0', has = Number(bal) > 0;
  return (
    <form onSubmit={(e) => void go(e)} className="stack" style={{ gap: 14 }}>
      <div className="seg" ref={tabs} role="tablist" aria-label="Trade">
        <button type="button" role="tab" aria-selected={side === 'buy'} onClick={() => tab('buy')}>Buy</button>
        <button type="button" role="tab" aria-selected={side === 'sell'} onClick={() => tab('sell')}>Sell</button>
      </div>
      <div className="pay">
        <label htmlFor="t-amt"><span>You pay</span>{side === 'sell' ? has && <span className="num">You have {pretty(bal)}</span> : t.state?.sol && <span className="num">You have {pretty(Number(t.state.sol).toFixed(chain === 'solana' ? 3 : 4))} {unit}</span>}</label>
        <div><input id="t-amt" inputMode="decimal" placeholder="0" value={amt} autoComplete="off" onChange={(e) => setAmt(e.target.value)} /><b>{side === 'buy' ? unit : symbol}</b></div>
        <div className="quick">{side === 'buy' ? QUICK[chain].map((v) => <button key={v} type="button" className="num" aria-pressed={amt === v} onClick={() => setAmt(v)}>{v}</button>)
          : [25, 50, 75, 100].map((v) => <button key={v} type="button" className="num" disabled={!has} onClick={() => setAmt(part(bal, v))}>{v === 100 ? 'Max' : `${v}%`}</button>)}</div>
      </div>
      <dl className="dl">
        <div><dt>You get about</dt><dd className="num" style={{ fontWeight: 600 }}>{quote ? `${pretty(quote)} ${side === 'buy' ? symbol : unit}` : asking && ok ? <Measuring>Checking…</Measuring> : '—'}</dd></div>
        <div><dt>Price may move by</dt><dd><div className="slip" role="group" aria-label="Slippage">{SLIPPAGES.map((n) => <button key={n} type="button" className="num" aria-pressed={t.slippage === n} onClick={() => t.setSlippage(n)}>{n}%</button>)}</div></dd></div>
        {t.state?.via === 'market' && <div><dt>Route</dt><dd>{chain === 'solana' ? 'Jupiter' : chain === 'bsc' ? 'Flap' : 'Uniswap'}</dd></div>}
        {me && has && side === 'buy' && <div><dt>You hold</dt><dd className="num">{pretty(bal)} {symbol}</dd></div>}
      </dl>
      {qerr && !t.error && <p className="err" role="alert">{qerr}</p>}
      {t.error && <p className="err" role="alert">{t.error}</p>}
      {sig && <p className="note note--ok" role="status">Done. <a className="a" href={explorerTx(sig, chain)} target="_blank" rel="noreferrer">See the transaction</a></p>}
      <button className="btn btn--go btn--big btn--wide" disabled={!t.state || t.busy || (!!me && !ok)}>{!t.state ? 'Loading…' : t.busy ? 'Waiting for your wallet…' : !me ? 'Connect wallet' : side === 'buy' ? `Buy ${symbol}` : `Sell ${symbol}`}</button>
      <WalletDialog open={dialog && !me} onClose={() => setDialog(false)} need={need} />
    </form>
  );
}
