import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CoinActions } from '@/components/coin/Actions';
import { Arrive } from '@/components/coin/Arrive';
import { Ava } from '@/components/coin/Ava';
import { Chart, MarketProvider, Trades } from '@/components/coin/Market';
import { ChainTag, Change, Locked, PairTag, Platform, Signed, Steps } from '@/components/coin/parts';
import { Sig } from '@/components/coin/Sig';
import { marketCapText } from '@/components/coin/text';
import { toView } from '@/components/coin/view';
import { IconBack, IconCheck } from '@/components/icons';
import { TradeIsland } from '@/components/islands';
import { Verify } from '@/components/measure/Record';
import { Copy } from '@/components/ui/bits';
import { compact, explorerAccount, explorerTx, short, units } from '@/components/ui/format';
import { CHAINS, padCoinUrl } from '@/lib/chains';
import { publicConfig } from '@/lib/config';
import { getCoin } from '@/lib/server/coins';

export const revalidate = 15;
type Props = { params: Promise<{ mint: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await getCoin((await params).mint);
  if (!c) return { title: 'Not found' };
  const title = `${c.name} (${c.symbol})`, description = c.description || `${c.planckAddress ? `${c.name}, signed with a quantum-safe key${c.sealed ? ' and locked in a vault' : ''}.` : `${c.name}, a Planck.fun platform coin.`}`;
  return { title, description, alternates: { canonical: `/coin/${c.mint}` }, openGraph: { title: `${title} — Planck.fun`, description, type: 'website' }, twitter: { card: 'summary_large_image', title: `${title} — Planck.fun`, description } }; // the picture is opengraph-image.tsx
}

export default async function CoinPage({ params }: Props) {
  const raw = await getCoin((await params).mint);
  if (!raw) notFound();
  const c = toView(raw), m = c.market, done = m?.graduated ?? false, chain = CHAINS[c.chain], open = c.chain === 'robinhood'; // Pons coins trade on the open market from the start
  const x = c.twitter && /^https:\/\/(www\.)?(x|twitter)\.com\//i.test(c.twitter) ? c.twitter : null;
  return (
    <div className="wrap coinpage">
      <div className="bar"><Link href="/" className="back"><IconBack size={16} />All coins</Link><CoinActions mint={c.mint} name={c.name} symbol={c.symbol} site={publicConfig.siteUrl} /></div>
      <MarketProvider mint={c.mint}>
        <div className="cols">
          <div className="stack">
            <header className="ct card">
              <Arrive mint={c.mint}><Ava src={c.imageUrl} digest={c.digest} name={c.name} size={72} eager /></Arrive>
              <div className="ct-id">
                <h1>{c.name} <span>{c.symbol}</span></h1>
                <div className="meta"><ChainTag chain={c.chain} text /><PairTag pair={c.pair} />{c.platform && <Platform />}{c.planckAddress && <Signed />}{c.sealed && <Locked>First buy locked</Locked>}<span>{c.age} ago</span><Copy text={c.mint} show={<span className="mono">{short(c.mint)}</span>} label="mint address" /><a className="a" href={padCoinUrl(c.mint, c.chain)} target="_blank" rel="noreferrer">{chain.pad}</a>{x && <a className="a" href={x} target="_blank" rel="noreferrer">X</a>}</div>
              </div>
              <div className="cap"><b className="num">{marketCapText(c)}</b><small>Market cap <Change v={c.change24h} /></small></div>
            </header>
            <div data-m="2"><Chart mint={c.mint} chain={c.chain} graduated={done} cap={m?.marketCap ?? null} /></div>
            <dl className="stats num" data-m="4">
              <div><dt>Price</dt><dd>{m ? `${m.price.toFixed(12).match(/^\d+\.0*\d{0,3}/)?.[0] ?? m.price} ${chain.coin}` : '—'}</dd></div>
              <div><dt>24 h volume</dt><dd>{compact(c.volume24h)} {chain.coin}</dd></div>
              <div><dt>24 h change</dt><dd>{c.change24h === null ? '—' : <Change v={c.change24h} />}</dd></div>
              <div><dt>Paired with</dt><dd>{c.pair?.symbol ?? chain.coin}</dd></div>
            </dl>
            <div data-m="6"><Trades symbol={c.symbol} creator={c.creator} chain={c.chain} /></div>
          </div>

          <aside aria-label="Trade">
            <div className="card" data-m="1"><TradeIsland mint={c.mint} symbol={c.symbol} chain={c.chain} /></div>
            {!open && <div className="card" data-m="3">
              <p className="prog"><span>{done ? 'Graduated' : 'Progress to graduation'}</span><b className="num">{m && m.progress !== null ? `${(m.progress * 100).toFixed(1)}%` : '—'}</b></p>
              <Steps progress={m?.progress ?? null} graduated={done} n={32} />
              {!done && <p className="hint">At 100% the coin moves to the open market.</p>}
            </div>}
            {c.planckAddress && <section className="card proof" aria-labelledby="proof" data-m="5">
              <h2 id="proof">Quantum signature<Signed /></h2>
              <p className="dim">The creator signed this exact coin with a quantum-safe key. No other coin has this pattern.</p>
              <div className="bigsig"><Sig digest={c.digest} rows={2} /></div>
              <ul className="ticks">
                <li><IconCheck size={17} /><span>It covers the name, ticker, image and creator.</span></li>
                <li><IconCheck size={17} /><span>The creator’s wallet is tied to the key that signed.</span></li>
                {c.chain !== 'solana' ? <li><IconCheck size={17} /><span>{c.chain === 'bsc' ? 'The address of the coin was made from the signature.' : 'The coin carries a hash of the signature on chain.'}</span></li> : <li data-no={c.sealed ? undefined : ''}><IconCheck size={17} /><span>{c.sealed ? <>The first buy{c.sealedAmount ? ` (${units(c.sealedAmount, 6, 0)} ${c.symbol})` : ''} went into the creator’s vault{c.vaultPda && <>, <a className="a hex" href={explorerAccount(c.vaultPda)} target="_blank" rel="noreferrer">{short(c.vaultPda)}</a></>}.</> : 'The creator did not lock a first buy.'}</span></li>}
              </ul>
              <Verify mint={c.mint} />
            </section>}
            <section className="card" aria-labelledby="about" data-m="7">
              <h2 id="about">About</h2>
              {c.description && <p style={{ margin: '4px 0 10px', overflowWrap: 'anywhere' }}>{c.description}</p>}
              <dl className="dl">
                <div><dt>Launched</dt><dd><time dateTime={c.createdAt}>{new Date(c.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} UTC</time></dd></div>
                <div><dt>Chain</dt><dd>{chain.name}</dd></div>
                <div><dt>Launchpad</dt><dd>{chain.pad}</dd></div>
                <div><dt>Creator</dt><dd><a className="hex" href={explorerAccount(c.creator, c.chain)} target="_blank" rel="noreferrer">{short(c.creator, 4, 4)}</a></dd></div>
                {c.planckAddress && <><div><dt>Quantum address</dt><dd><a className="hex" href={`/measure?q=${c.planckAddress}`}>{short(c.planckAddress, 6, 4)}</a></dd></div>
                <div><dt>Digest</dt><dd className="hex"><Copy text={c.digest} show={short(c.digest, 6, 4)} label="digest" /></dd></div></>}
                <div><dt>Transaction</dt><dd><a className="hex" href={explorerTx(c.signature, c.chain)} target="_blank" rel="noreferrer">{short(c.signature, 4, 4)}</a></dd></div>
              </dl>
            </section>
          </aside>
        </div>
      </MarketProvider>
    </div>
  );
}
