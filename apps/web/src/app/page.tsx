import Link from 'next/link';
import { Spectrum } from '@/components/coin/Spectrum';
import { toView } from '@/components/coin/view';
import { getStats, listCoins } from '@/lib/server/coins';
import { Blackbody } from '@/viz/Blackbody';
import { FieldLines } from '@/viz/FieldLines';
import { Quantised } from '@/viz/Quantised';
import { temperatureOf } from '@/viz/paint/spectrum';

export const revalidate = 15;

export default async function Home() {
  const [coins, stats] = await Promise.all([listCoins({ sort: 'newest', q: '', limit: 61 }), getStats()]);
  const n = (v: number) => v.toLocaleString('en-US');
  return (
    <>
      <section className="hero">
        <h1><span className="l">Energy comes in <Quantised>quanta.</Quantised></span> <span className="l">So do beginnings.</span></h1>
        <div className="hero-plate">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/plates/hero-hohlraum-ink.webp" srcSet="/plates/hero-hohlraum-ink.webp 1536w, /plates/hero-hohlraum-ink@2x.webp 3072w" sizes="(max-width: 899px) 168vw, 72vw" width={1536} height={1024} alt="Engraving of a heated cavity in section, with light leaving through its one small opening" fetchPriority="high" className="bleed" />
        </div>
        <div className="hero-body">
          <p className="lead">A launchpad on pump.fun. Every coin is signed with a post-quantum key, and its creator&rsquo;s tokens can be sealed in a cavity no elliptic curve can open.</p>
          <div className="row"><Link href="/emit" className="btn btn--solid">Emit a coin</Link><Link href="/hohlraum" className="btn">Open the Hohlraum</Link></div>
        </div>
      </section>

      <section className="dark fig1"><Blackbody rest={temperatureOf(stats.emitted24h)} emitted24h={stats.emitted24h} /></section>

      <section className="wrap" style={{ paddingTop: 'var(--gap)' }} id="spectrum">
        <div className="taf">
          <span className="taf-no">Taf. I</span><h2>Spectrum</h2><span className="fraktur" lang="de">Spektrum</span>
        </div>
        <p className="lead" style={{ margin: '18px 0 0', maxWidth: '34em' }}>
          {stats.emittedTotal > 0 ? <>{n(stats.emittedTotal)} coins emitted, {n(stats.sealedTotal)} of them sealed. </> : null}
          Each strip is the fingerprint of one signed digest. Change a letter and every line moves.
        </p>
        <Spectrum initial={coins.map(toView)} />
      </section>

      <section className="wrap" style={{ paddingTop: 'var(--gap)' }}>
        <div className="invite">
          <div>
            <h2>A Hohlraum is a sealed cavity. Planck studied the light inside one. <span className="it">Ours holds value, and opens only to a hash.</span></h2>
            <Link href="/annalen#protocol" className="lead">Read how it is sealed</Link>
          </div>
          <figure style={{ margin: 0 }}><FieldLines /></figure>
        </div>
      </section>
    </>
  );
}
