import Link from 'next/link';
import { Board } from '@/components/coin/Board';
import { PulseStrip } from '@/components/coin/PulseStrip';
import { SigPlay } from '@/components/coin/SigPlay';
import { toView } from '@/components/coin/view';
import { IconArrow, IconSpark, IconVault, IconVerify } from '@/components/icons';
import { Print } from '@/components/ui/Art';
import { getPulse, listCoins } from '@/lib/server/coins';
import { HeroArt } from '@/viz/HeroArt';

export const revalidate = 15;

export default async function Home() {
  const [coins, pulse] = await Promise.all([listCoins({ sort: 'newest', limit: 60 }), getPulse()]);
  return (
    <div className="wrap home">
      <section className="hero">
        <HeroArt kind="hero" /><HeroArt kind="hero-s" />
        <div className="hero-a">
          <h1>Launch a coin.<br />Signed for the<br />quantum age.</h1>
        </div>
        <div className="hero-b">
          <p>Connect a wallet, add a picture, go live on Solana, BNB Chain or Robinhood Chain. Your coin is signed on the way.</p>
          <div className="row"><Link href="/emit" className="btn btn--white"><i><IconSpark size={16} /></i>Launch a coin</Link><Link href="/annalen" className="btn btn--line"><IconArrow size={16} />How it works</Link></div>
        </div>
      </section>

      <PulseStrip initial={pulse} />

      <section className="panel" aria-labelledby="all"><h2 id="all" className="sr-only">All coins</h2><Board initial={coins.map(toView)} /></section>

      <section className="why card" aria-labelledby="why">
        <div>
          <h2 id="why">Every coin here is signed</h2>
          <p>When you launch, your browser signs the name, the ticker and the picture with a key that a quantum computer cannot break. The strip under a coin is drawn from what was signed. Anyone can check it, in their own browser, without a wallet.</p>
          <div className="row"><Link href="/measure" className="btn btn--go"><IconVerify size={16} />Verify a coin</Link><Link href="/hohlraum" className="btn"><IconVault size={16} />See how the vault works</Link></div>
        </div>
        <SigPlay />
      </section>

      <section className="trio" aria-labelledby="how">
        <h2 id="how">How a launch works</h2>
        <ol>
          <li><Link href="/emit"><Print n="pinch" w={360} h={240} /><h3>Make it</h3><p>Pick a chain and connect a wallet. Add a picture, a name and a ticker. That is all.</p><span className="trio-go">Open the launch form<IconArrow size={15} /></span></Link></li>
          <li><Link href="/annalen#sign"><Print n="press" w={360} h={240} /><h3>Launch it</h3><p>Your browser signs the coin in the background. You approve once, and it trades on pump.fun, Flap or Pons.</p><span className="trio-go">See each step, with its code<IconArrow size={15} /></span></Link></li>
          <li><Link href="/hohlraum"><Print n="cup" w={360} h={240} /><h3>Keep it</h3><p>Claim your creator fees here. On Solana, lock your own tokens in a vault that a stolen wallet cannot open.</p><span className="trio-go">Try the vault demo<IconArrow size={15} /></span></Link></li>
        </ol>
      </section>
    </div>
  );
}
