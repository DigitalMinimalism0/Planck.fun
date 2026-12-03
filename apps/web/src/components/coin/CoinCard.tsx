'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { EnergyLevels } from '@/viz/EnergyLevels';
import { SpectralSignature } from '@/viz/SpectralSignature';
import { compact, usd } from '@/components/ui/format';
import { Flash } from '@/components/ui/Flash';
import { Ava } from './Ava';
import { Busy } from './Busy';
import { leaveFrom } from './hop';
import { Change, SealIcon, Spark } from './parts';
import { marketCapText } from './text';
import type { CoinView } from './view';

/** One coin, printed: its image as uploaded, its spectrum, its numbers, its energy level. */
export function CoinCard({ coin: c, first, fresh }: { coin: CoinView; first?: boolean; fresh?: boolean }) {
  const card = useRef<HTMLAnchorElement>(null), pic = useRef<HTMLDivElement>(null), r = useRouter(), asked = useRef(false);
  const [at, setAt] = useState<number | null>(null);
  // on a touch screen, the cards in the middle of the screen light up by themselves
  useEffect(() => {
    const el = card.current; if (!el || !matchMedia('(hover: none)').matches) return;
    const io = new IntersectionObserver((es) => { el.toggleAttribute('data-mid', es[es.length - 1]!.isIntersecting); }, { rootMargin: '-42% 0px -42% 0px' });
    io.observe(el); return () => io.disconnect();
  }, []);
  const rate = c.market?.marketCapUsd != null && c.market.marketCapSol ? c.market.marketCapUsd / c.market.marketCapSol : null;
  const then = at !== null ? c.spark[at] : undefined;
  const lo = Math.min(...c.spark), hi = Math.max(...c.spark), pinY = then !== undefined ? 5 + (1 - (then - lo) / (hi - lo || 1)) * 26 : 0; // the same numbers as in Spark, h = 40
  const scrub = (e: React.PointerEvent<HTMLDivElement>) => { if (e.pointerType !== 'mouse') return; const b = e.currentTarget.getBoundingClientRect(); setAt(Math.round(Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)) * (c.spark.length - 1))); };

  return (
    <Link ref={card} href={`/coin/${c.mint}`} className={first ? 'plate plate--first' : 'plate'} prefetch={false} data-mint={c.mint} data-fresh={fresh || undefined}
      onClick={() => leaveFrom(c.mint, pic.current)} onPointerEnter={(e) => { if (!asked.current && e.pointerType === 'mouse') { asked.current = true; r.prefetch(`/coin/${c.mint}`); } }}>
      <div className="pic"><div ref={pic} style={first ? undefined : { height: '100%' }}>
        <Ava src={c.imageUrl} digest={c.digest} name={c.name} fill n={first ? 96 : 56} />
        {fresh && <span className="stamp">Just launched</span>}
      </div></div>
      <div className="spectrum">{c.planckAddress && <SpectralSignature digest={c.digest} lines={c.lines} quiet />}</div>
      <div className="meta">
        <div><h3>{c.name}</h3><span className="tick">{c.symbol}</span></div>
        <p className="facts2"><b className="num">{then !== undefined ? (rate ? usd(then * rate) : `${compact(then)} SOL`) : <Flash value={c.market?.marketCapSol ?? null}>{marketCapText(c)}</Flash>}</b>{then !== undefined ? <span>earlier today</span> : <><Change v={c.change24h} /> {c.age} ago{c.market?.graduated ? ' · graduated' : ''}</>}{c.platform && <><br /><span className="seal">Platform coin</span></>}{c.sealed && <><br /><span className="seal"><SealIcon />Locked</span></>}</p>
        <div className="ladder"><EnergyLevels progress={c.market?.progress ?? null} graduated={c.market?.graduated ?? false} width={first ? 84 : 40} height={first ? 150 : 84} /></div>
      </div>
      {c.spark.length > 1 && <div className="spark" onPointerMove={scrub} onPointerLeave={() => setAt(null)}><Spark data={c.spark} up={(c.change24h ?? 0) >= 0} h={40} />{at !== null && <i className="pin" style={{ left: `${(at / (c.spark.length - 1)) * 100}%`, '--y': `${pinY}px` } as CSSProperties} />}</div>}
      <Busy />
    </Link>
  );
}
