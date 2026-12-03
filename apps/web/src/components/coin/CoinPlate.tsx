'use client';
import Link from 'next/link';
import { EnergyLevels } from '@/viz/EnergyLevels';
import { Halftone } from '@/viz/Halftone';
import { SpectralSignature } from '@/viz/SpectralSignature';
import { marketCapText } from './text';
import type { CoinView } from './view';

export function CoinPlate({ coin: c, first }: { coin: CoinView; first?: boolean }) {
  return (
    <Link href={`/coin/${c.mint}`} className={first ? 'plate plate--first' : 'plate'} prefetch={false}>
      <div className="pic"><div style={{ width: '100%', height: '100%' }}><div style={first ? undefined : { height: '100%' }}><Halftone src={c.imageUrl} digest={c.digest} n={first ? 96 : 60} label={`${c.name}, drawn in halftone`} /></div></div></div>
      <div className="strip"><SpectralSignature digest={c.digest} lines={c.lines} quiet /></div>
      <div className="plate-meta">
        <div><h3>{c.name}</h3><span className="tick">{c.symbol}</span></div>
        <p className="facts">
          <b>{marketCapText(c)}</b>
          <span>{c.age}{c.market?.graduated ? ' · Graduated' : ''}</span>
          {c.sealed && <><br /><span className="seal-mark"><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor"><circle cx="8" cy="8" r="6.6" strokeWidth="1.6" /><circle cx="8" cy="8" r="2" fill="currentColor" stroke="none" /></svg>Sealed</span></>}
        </p>
        <EnergyLevels progress={c.market?.progress ?? null} graduated={c.market?.graduated ?? false} width={first ? 84 : 44} height={first ? 168 : 92} />
      </div>
    </Link>
  );
}
