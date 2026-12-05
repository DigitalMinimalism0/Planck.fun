'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { coinsOf, coinsWatched } from '@/app/actions';
import { useFees } from '@/lib/client/fees';
import { useEvmFees } from '@/lib/client/fees-evm';
import { useWallets } from '@/components/site/Account';
import { CoinCard } from '@/components/coin/CoinCard';
import { PairIcon } from '@/components/coin/parts';
import type { CoinView } from '@/components/coin/view';
import { ConnectButton } from '@/components/site/Account';
import { Failed, Measuring } from '@/components/ui/bits';
import { short, usd } from '@/components/ui/format';
import { useStars } from '@/lib/client/stars';
import { isEvmAddress, isSolAddress } from '@/lib/chains';
import { Earn, LookUp, VisitMe, WatchEmpty, WatchPanel } from './parts';

const pretty = (s: string) => { const n = Number(s); return n >= 1000 ? n.toLocaleString('en-US', { maximumFractionDigits: 0 }) : n.toLocaleString('en-US', { maximumFractionDigits: n >= 1 ? 4 : 9 }); };

export default function MyCoins() {
  const w = useWallets(), any = !!(w.solana || w.evm);
  const [coins, setCoins] = useState<CoinView[] | null>(null), [failed, setFailed] = useState(false);
  useEffect(() => {
    setCoins(null); setFailed(false);
    if (!any) return;
    let on = true;
    Promise.all([w.solana, w.evm].map((a) => (a ? coinsOf(a) : []))).then((l) => on && setCoins(l.flat().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)))).catch(() => on && setFailed(true));
    return () => { on = false; };
  }, [any, w.solana, w.evm]);
  const quotes = useMemo(() => (coins ?? []).flatMap((c) => (c.pair ? [c.pair.mint] : [])), [coins]);
  const f = useFees(quotes), g = useEvmFees(), total = (f.fees ?? []).reduce((s, x) => s + (x.pair.priceUsd ? Number(x.amount) * x.pair.priceUsd : 0), 0);

  if (!any) return <Visitor />;
  return (
    <div className="stack" style={{ gap: 20 }}>
      {w.solana && <section className="fees" aria-labelledby="fees">
        <div><h2 id="fees">Creator fees</h2>
          {!f.fees ? <Measuring>Reading what pump.fun holds for you…</Measuring>
            : !f.fees.length ? <p>Nothing to claim right now. You earn a share of every trade of your coins.</p>
              : <><p className="fees-sum num">{total > 0 ? usd(total) : `${pretty(f.fees[0].amount)} ${f.fees[0].pair.symbol}`}</p><ul>{f.fees.map((x) => <li key={x.pair.mint} className="num"><PairIcon pair={x.pair} size={18} />{pretty(x.amount)} {x.pair.symbol}</li>)}</ul></>}
        </div>
        <div className="fees-b"><button type="button" className="btn btn--white" disabled={f.busy || !f.fees?.length} onClick={() => void f.claim()}>{f.busy ? 'Waiting for your wallet…' : 'Claim all'}</button><button type="button" className="btn btn--line" disabled={f.busy} onClick={() => void f.refresh()}>Refresh</button></div>
      </section>}
      {w.evm && <section className="fees" aria-labelledby="fees2">
        <div><h2 id="fees2">Creator fees on Robinhood Chain</h2>
          {g.wei === null ? <Measuring>Reading what Pons holds for you…</Measuring> : g.wei === 0n ? <p>Nothing to claim right now. You earn 70% of the 1% fee on every trade. On BNB Chain, a trade tax is paid to your wallet by itself.</p> : <p className="fees-sum num">{pretty(g.text)} ETH</p>}
        </div>
        <div className="fees-b"><button type="button" className="btn btn--white" disabled={g.busy || !g.wei} onClick={() => void g.claim()}>{g.busy ? 'Waiting for your wallet…' : 'Claim'}</button><button type="button" className="btn btn--line" disabled={g.busy} onClick={() => void g.refresh()}>Refresh</button></div>
      </section>}
      {g.error && <Failed detail={g.error} />}
      {f.error && <Failed detail={f.error} />}
      <section className="panel" aria-labelledby="mine"><div className="ctl"><h2 id="mine">Launched by you</h2><Link href="/emit" className="btn btn--go">Launch a coin</Link></div>
        {failed ? <div style={{ padding: 16 }}><Failed detail="Your coins could not be loaded. Reload the page." /></div>
          : !coins ? <div style={{ padding: 16 }}><Measuring /></div>
            : !coins.length ? <div className="empty"><h3>No coins yet</h3><p>Your first one will show up here.</p></div>
              : <div className="coins">{coins.map((c) => <CoinCard key={c.mint} coin={c} />)}</div>}
      </section>
      <Watching />
    </div>
  );
}

/** The coins this browser watches. No wallet is needed for that. */
function Watching() {
  const stars = useStars(), key = stars.list.join(','), [coins, setCoins] = useState<CoinView[] | null>(null);
  useEffect(() => {
    if (!key) return;
    let on = true;
    coinsWatched(key.split(',')).then((r) => on && setCoins(r)).catch(() => on && setCoins([]));
    return () => { on = false; };
  }, [key]);
  const shown = key ? coins : [];
  return (
    <WatchPanel kept={stars.list.length > 0}>
      {!shown ? <div style={{ padding: 16 }}><Measuring /></div> : !shown.length ? <WatchEmpty /> : <div className="coins">{shown.map((c) => <CoinCard key={c.mint} coin={c} />)}</div>}
    </WatchPanel>
  );
}

/** Without a wallet: look up anybody's coins, and see what a creator earns. */
function Visitor() {
  const [q, setQ] = useState(''), [who, setWho] = useState(''), [coins, setCoins] = useState<CoinView[] | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const look = async (text: string) => {
    const t = text.trim(), a = isEvmAddress(t) ? t.toLowerCase() : t;
    if (!isEvmAddress(t) && !isSolAddress(t)) { setErr('That is not a wallet address. It starts with 0x, or is 32 to 44 letters and digits.'); return; }
    setErr(null); setBusy(true); setWho(a);
    try { setCoins(await coinsOf(a)); history.replaceState(null, '', `?wallet=${a}`); } catch { setErr('The coins could not be loaded. Try again.'); } finally { setBusy(false); }
  };
  useEffect(() => { const w = new URLSearchParams(location.search).get('wallet'); if (w) { setQ(w); void look(w); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="visit">
        <VisitMe><ConnectButton>Connect wallet</ConnectButton></VisitMe>
        <LookUp value={q} busy={busy} error={err} onChange={setQ} onSubmit={(e) => { e.preventDefault(); void look(q); }} />
      </div>
      <Watching />
      {coins && <section className="panel" aria-labelledby="theirs"><div className="ctl"><h2 id="theirs">Launched by <span className="mono">{short(who, 6, 6)}</span></h2></div>
        {!coins.length ? <div className="empty"><h3>Nothing yet</h3><p>This wallet has not launched a coin here.</p></div> : <div className="coins">{coins.map((c) => <CoinCard key={c.mint} coin={c} />)}</div>}
      </section>}
      <Earn />
    </div>
  );
}
