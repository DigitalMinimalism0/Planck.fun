'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef } from 'react';
import { Flash } from '@/components/ui/Flash';
import { compact } from '@/components/ui/format';
import { IconCheck } from '@/components/icons';
import { Star } from './Actions';
import { Ava } from './Ava';
import { Busy } from './Busy';
import { leaveFrom } from './hop';
import { CHAINS } from '@/lib/chains';
import { ChainTag, Change, Locked, PairTag, Platform, Spark, Steps } from './parts';
import { Sig } from './Sig';
import { marketCapText } from './text';
import type { CoinView } from './view';

/** One coin on the board: what it is, what it is worth, how far it has come. */
export function CoinCard({ coin: c, fresh }: { coin: CoinView; fresh?: boolean }) {
  const pic = useRef<HTMLDivElement>(null), r = useRouter(), asked = useRef(false), m = c.market;
  const pct = m && m.progress !== null ? Math.floor(m.progress * 100) : null;
  return (
    <Link href={`/coin/${c.mint}`} className="coin" prefetch={false} data-mint={c.mint} data-fresh={fresh || undefined}
      onClick={() => leaveFrom(c.mint, pic.current)} onPointerEnter={(e) => { if (!asked.current && e.pointerType === 'mouse') { asked.current = true; r.prefetch(`/coin/${c.mint}`); } }}>
      <div className="coin-top">
        <div className="coin-pic" ref={pic}><Ava src={c.imageUrl} digest={c.digest} name={c.name} fill /><Star mint={c.mint} name={c.name} /></div>
        <div className="coin-id">
          <h3><span>{c.name}</span>{c.planckAddress && <i className="sgn" title="Signed with a quantum-safe key"><IconCheck size={11} strokeWidth={3} /><span className="sr-only">Signed</span></i>}</h3>
          <p><ChainTag chain={c.chain} /><span className="tick">{c.symbol}</span><PairTag pair={c.pair} /></p>
          <p className="tags">{fresh ? <span className="tag tag--new">Just launched</span> : <span className="dim">{c.age}</span>}{c.sealed && <Locked />}{c.platform && <Platform />}</p>
        </div>
        <div className="coin-cap"><b className="num"><Flash value={m?.marketCap ?? null}>{marketCapText(c)}</Flash></b><Change v={c.change24h} /><Spark data={c.spark} up={(c.change24h ?? 0) >= 0} w={72} h={26} /></div>
      </div>
      <div className="coin-bar">{c.chain === 'robinhood' ? <span className="dim">Open market</span> : <Steps progress={m?.progress ?? null} graduated={m?.graduated ?? false} />}<span className="num">{m?.graduated ? 'Graduated' : pct === null ? '' : `${pct}%`}</span><span className="num vol">{c.volume24h ? `Vol ${compact(c.volume24h)} ${CHAINS[c.chain].coin}` : ''}</span></div>
      {c.planckAddress ? <div className="coin-sig"><Sig digest={c.digest} /></div> : <div className="coin-sig" />}
      <Busy />
    </Link>
  );
}
