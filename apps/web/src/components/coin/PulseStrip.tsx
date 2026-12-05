'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { queryPulse } from '@/app/actions';
import { age, usd } from '@/components/ui/format';
import { CHAINS } from '@/lib/chains';
import type { Pulse } from '@/lib/types';
import { Ava } from './Ava';

const amount = (n: number) => (n >= 100 ? n.toFixed(0) : n >= 1 ? n.toFixed(2) : n.toPrecision(2));

/** What is going on right now: the totals, and the newest trades, one at a time. */
export function PulseStrip({ initial }: { initial: Pulse }) {
  const [p, setP] = useState(initial), [i, setI] = useState(0), [now, setNow] = useState<number | null>(null), [held, setHeld] = useState(false);
  const n = p.trades.length, t = n ? p.trades[i % n] : null, s = p.stats;
  useEffect(() => { setP(initial); }, [initial]);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => { if (!document.hidden) queryPulse().then((x) => { setP(x); setNow(Date.now()); }).catch(() => { /* keeps what it has */ }); }, 20_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (n < 2 || held || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => { if (!document.hidden) { setI((k) => (k + 1) % n); setNow(Date.now()); } }, 3200);
    return () => clearInterval(t);
  }, [n, held]);
  if (!s.emittedTotal) return null;
  const count = (v: number, one: string, many: string) => <li><b className="num">{v.toLocaleString('en-US')}</b> {v === 1 ? one : many}</li>;
  return (
    <section className="pulse" aria-label="Right now">
      <ul className="pulse-n">
        {count(s.emittedTotal, 'coin', 'coins')}
        {s.signedTotal > 0 && count(s.signedTotal, 'signed', 'signed')}
        {s.sealedTotal > 0 && count(s.sealedTotal, 'first buy locked', 'first buys locked')}
        {p.volumeUsd !== null && p.volumeUsd > 0 && <li><b className="num">{usd(p.volumeUsd)}</b> traded today</li>}
      </ul>
      {t && (
        <Link href={`/coin/${t.mint}`} prefetch={false} className="pulse-t" key={t.signature} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
          <i className="live" aria-hidden="true" />
          <Ava src={t.imageUrl} digest={t.digest} name="" size={24} />
          <b>{t.symbol}</b>
          <span className={t.side === 'buy' ? 'up' : 'down'}>{t.side === 'buy' ? 'Buy' : 'Sell'}</span>
          <span className="num">{amount(t.amount)} {CHAINS[t.chain].coin}</span>
          {now !== null && <span className="dim">{age(t.at, now)} ago</span>}
        </Link>
      )}
    </section>
  );
}
