import type { Metadata } from 'next';
import { MeasureDesk, type Example } from '@/components/measure/MeasureDesk';
import { Print } from '@/components/ui/Art';
import { IconCoin, IconSign, IconVault, IconWallet } from '@/components/icons';
import { listCoins } from '@/lib/server/coins';
import type { ChainId } from '@/lib/chains';

export const metadata: Metadata = { title: 'Verify a coin', description: 'Check the quantum signature of a coin in your own browser.' };
export const revalidate = 60;

/** The newest signed coin of each chain, so a visitor can try a check without an address of their own. */
async function examples(): Promise<Example[]> {
  const list = (await listCoins({ limit: 500 })).filter((c) => c.planckAddress && !c.platform);
  const seen = new Set<ChainId>(), out: Example[] = [];
  for (const c of list) if (!seen.has(c.chain)) { seen.add(c.chain); out.push({ mint: c.mint, name: c.name, symbol: c.symbol, chain: c.chain, image: c.imageUrl, digest: c.digest }); }
  return out.slice(0, 3);
}

const CHECKS = [
  { icon: <IconCoin size={20} />, title: 'The coin is real', text: 'Read straight from the chain: who created it, and when.' },
  { icon: <IconSign size={20} />, title: 'The signature fits', text: 'A quantum-safe key signed exactly this name, ticker and picture. Change one letter and it fails.' },
  { icon: <IconWallet size={20} />, title: 'The creator stands behind it', text: 'The wallet that created the coin is tied to that key.' },
  { icon: <IconVault size={20} />, title: 'Tokens in a vault', text: 'On Solana: whether the creator locked part of the coin in a vault.' },
];

export default async function MeasurePage() {
  return (
    <div className="wrap page">
      <div className="page-head"><h1>Verify a coin</h1><p>Paste an address, or try one of ours. Your browser reads the coin and checks its signature by itself.</p></div>
      <div className="cols">
        <div className="stack">
          <MeasureDesk examples={await examples().catch(() => [])} />
          <section className="card" aria-labelledby="what">
            <h2 id="what">What gets checked</h2>
            <ul className="checks">{CHECKS.map((c) => <li key={c.title}><i>{c.icon}</i><span><b>{c.title}</b>{c.text}</span></li>)}</ul>
            <p className="dim small" style={{ margin: '14px 0 0' }}>A valid signature shows who approved the coin. It does not show that the coin is worth anything.</p>
          </section>
        </div>
        <aside><div className="artpanel"><Print n="verify" w={540} h={420} eager /></div></aside>
      </div>
    </div>
  );
}
