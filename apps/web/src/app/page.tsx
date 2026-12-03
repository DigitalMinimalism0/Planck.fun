import Link from 'next/link';
import { Board } from '@/components/coin/Board';
import { CoinCard } from '@/components/coin/CoinCard';
import { toView } from '@/components/coin/view';
import { getStats, listCoins } from '@/lib/server/coins';
import { Blackbody } from '@/viz/Blackbody';
import { Dot } from '@/components/ui/Art';
import { HowFigures } from '@/viz/HowFigures';
import { Plate } from '@/viz/Plate';
import { temperatureOf } from '@/viz/paint/spectrum';
import { Quantised } from '@/viz/Quantised';

export const revalidate = 15;

export default async function Home() {
  const [coins, hot, stats] = await Promise.all([listCoins({ sort: 'newest', limit: 60 }), listCoins({ sort: 'trending', limit: 7 }), getStats()]);
  const n = (v: number) => v.toLocaleString('en-US');
  return (
    <>
      <section className="hero">
        <Plate art="wave" />
        <div className="wrap">
          <h1><span className="l">Launch a coin,</span> <span className="l"><span className="it">signed in</span> <Quantised>quanta.</Quantised></span></h1>
          <p className="lead">A launchpad on pump.fun. Your coin carries a signature made to withstand quantum computers, and your own tokens can go into a vault that a stolen wallet cannot open.</p>
          <div className="row"><Link href="/emit" className="btn btn--go btn--big">Launch a coin</Link><Link href="/annalen" className="btn btn--big">How it works</Link></div>
        </div>
      </section>
      <nav className="tiles" aria-label="What you can do here">
        <Link href="/emit"><Dot n="coin" size={92} /><span><b>Launch a coin</b>Three steps. It goes live on pump.fun, signed with your quantum key.</span></Link>
        <Link href="/hohlraum"><Dot n="vault" size={92} /><span><b>Lock it in a vault</b>Keep SOL and tokens where a stolen wallet cannot reach them.</span></Link>
        <Link href="/measure"><Dot n="verify" size={92} /><span><b>Check any coin</b>Your browser checks the signature by itself.</span></Link>
      </nav>
      {stats.emittedTotal > 0 && <dl className="facts num">
        <div><dt>coins launched</dt><dd>{n(stats.emittedTotal)}</dd></div>
        <div><dt>in the last 24 hours</dt><dd>{n(stats.emitted24h)}</dd></div>
        <div><dt>with tokens locked</dt><dd>{n(stats.sealedTotal)}</dd></div>
      </dl>}

      <div className="wrap">
        {coins.length >= 5 && <section className="sec" aria-labelledby="trend"><div className="sec-h"><h2 id="trend">Trending</h2><p>Most traded in the last 24 hours. Nobody can pay for a place.</p></div><div className="plates">{hot.map((c, i) => <CoinCard key={c.mint} coin={toView(c)} first={i === 0} />)}</div></section>}
        <section className="sec" aria-labelledby="all"><div className="sec-h"><h2 id="all">All coins</h2><p>The strip on each coin is the spectrum of its signature.</p></div><Board initial={coins.map(toView)} /></section>
      </div>

      <section className="dark fig1"><Blackbody rest={temperatureOf(stats.emitted24h)} emitted24h={stats.emitted24h} /></section>

      <div className="wrap" style={{ paddingBottom: 90 }}>
        <section className="sec" aria-labelledby="how"><div className="sec-h"><h2 id="how">Three steps to your coin</h2><span className="row"><Link className="link" href="/annalen#sign">Every step, with the code</Link><Link className="link" href="/emit">Start</Link></span></div><HowFigures /></section>
      </div>

      <section className="make"><h2>Make yours.</h2><p>An image, a name and about two minutes.</p><Link href="/emit" className="btn btn--big">Launch a coin</Link></section>
    </>
  );
}
