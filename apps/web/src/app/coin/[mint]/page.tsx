import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Arrive } from '@/components/coin/Arrive';
import { Ava } from '@/components/coin/Ava';
import { Chart, MarketProvider, Trades } from '@/components/coin/Market';
import { Change, Locked, Platform, Signed, Steps } from '@/components/coin/parts';
import { marketCapText } from '@/components/coin/text';
import { toView } from '@/components/coin/view';
import { IconBack, IconCheck } from '@/components/icons';
import { TradeIsland } from '@/components/islands';
import { Verify } from '@/components/measure/Record';
import { Copy } from '@/components/ui/bits';
import { compact, explorerAccount, explorerTx, short, units } from '@/components/ui/format';
import { getCoin } from '@/lib/server/coins';
import { SpectralSignature } from '@/viz/SpectralSignature';

export const revalidate = 15;
type Props = { params: Promise<{ mint: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await getCoin((await params).mint);
  if (!c) return { title: 'Not found' };
  const title = `${c.name} (${c.symbol})`, description = c.description || `${c.planckAddress ? `${c.name}, signed with a quantum-safe key${c.sealed ? ' and locked in a vault' : ''}.` : `${c.name}, a Planck.fun platform coin.`}`;
  return { title, description, alternates: { canonical: `/coin/${c.mint}` }, openGraph: { title: `${title} — Planck.fun`, description, type: 'website', images: ['/og.jpg'] }, twitter: { card: 'summary_large_image', title: `${title} — Planck.fun`, description, images: ['/og.jpg'] } };
}

export default async function CoinPage({ params }: Props) {
  const raw = await getCoin((await params).mint);
  if (!raw) notFound();
  const c = toView(raw), m = c.market, done = m?.graduated ?? false;
  const x = c.twitter && /^https:\/\/(www\.)?(x|twitter)\.com\//i.test(c.twitter) ? c.twitter : null;
  return (
    <div className="wrap" style={{ paddingTop: 22, paddingBottom: 96 }}>
      <Link href="/" className="back"><IconBack size={17} />All coins</Link>
      <header className="ct">
        <Arrive mint={c.mint}><Ava src={c.imageUrl} digest={c.digest} name={c.name} size={76} eager /></Arrive>
        <div style={{ minWidth: 0, flex: '1 1 260px' }}>
          <h1>{c.name} <span className="dim" style={{ fontWeight: 500 }}>{c.symbol}</span></h1>
          <div className="meta">{c.platform && <Platform />}{c.planckAddress && <Signed />}{c.sealed && <Locked>First buy locked</Locked>}<span>{c.age} ago</span><Copy text={c.mint} show={<span className="mono">{short(c.mint)}</span>} label="mint address" /><a className="a" href={`https://pump.fun/coin/${c.mint}`} target="_blank" rel="noreferrer">pump.fun</a>{x && <a className="a" href={x} target="_blank" rel="noreferrer">X</a>}</div>
        </div>
        <div className="cap"><b className="num">{marketCapText(c)}</b><small>Market cap <Change v={c.change24h} /></small></div>
      </header>

      <MarketProvider mint={c.mint}>
        <div className="cols">
          <div className="stack" style={{ gap: 18 }}>
            <Chart mint={c.mint} graduated={done} capSol={m?.marketCapSol ?? null} />
            <section className="card" aria-label="Numbers">
              <dl className="stats num">
                <div><dt>Price</dt><dd>{m ? `${m.priceSol.toFixed(12).match(/^\d+\.0*\d{0,3}/)?.[0] ?? m.priceSol} SOL` : 'Not read'}</dd></div>
                <div><dt>24 h volume</dt><dd>{compact(c.volume24hSol)} SOL</dd></div>
                <div><dt>24 h change</dt><dd>{c.change24h === null ? '—' : <Change v={c.change24h} />}</dd></div>
                <div><dt>Supply</dt><dd>1B</dd></div>
              </dl>
            </section>
            <Trades symbol={c.symbol} creator={c.creator} />
          </div>

          <aside aria-label="Trade">
            <div className="card"><TradeIsland mint={c.mint} symbol={c.symbol} graduated={done} /></div>
            <div className="card" style={{ padding: 18 }}>
              <p style={{ margin: '0 0 10px', display: 'flex', justifyContent: 'space-between', fontSize: 15 }}><span>{done ? 'Graduated' : 'Progress to graduation'}</span><b className="num">{m ? `${(m.progress * 100).toFixed(1)}%` : '—'}</b></p>
              <Steps progress={m?.progress ?? null} graduated={done} />
              {!done && <p className="hint" style={{ marginTop: 10 }}>At 100% the coin moves to the open market.</p>}
            </div>
          </aside>
        </div>
      </MarketProvider>

      <div className="cols">
        {c.planckAddress && <section className="card proof" aria-labelledby="proof">
          <h2 id="proof">Quantum signature</h2>
          <p className="dim" style={{ margin: 0 }}>The creator signed this exact coin with a quantum-safe key. The colour lines are drawn from that signature’s digest, so no other coin has the same strip.</p>
          <div className="spectrum"><SpectralSignature digest={c.digest} lines={c.lines} scale /></div>
          <ul className="ticks">
            <li><IconCheck size={18} /><span>Name, ticker, image and creator are covered by the signature.</span></li>
            <li><IconCheck size={18} /><span>The signing key is linked to the creator’s wallet on Solana.</span></li>
            <li data-no={c.sealed ? undefined : ''}><IconCheck size={18} /><span>{c.sealed ? <>The first buy{c.sealedAmount ? ` (${units(c.sealedAmount, 6, 0)} ${c.symbol})` : ''} went into the creator’s vault{c.vaultPda && <>, <a className="a hex" href={explorerAccount(c.vaultPda)} target="_blank" rel="noreferrer">{short(c.vaultPda)}</a></>}.</> : 'The creator did not lock a first buy.'}</span></li>
          </ul>
          <Verify mint={c.mint} />
        </section>}
        <section className="card" aria-labelledby="about">
          <h2 id="about">About</h2>
          {c.description && <p style={{ margin: '6px 0 12px', overflowWrap: 'anywhere' }}>{c.description}</p>}
          <dl className="dl">
            <div><dt>Launched</dt><dd><time dateTime={c.createdAt}>{new Date(c.createdAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} UTC</time></dd></div>
            <div><dt>Creator</dt><dd><a className="hex" href={explorerAccount(c.creator)} target="_blank" rel="noreferrer">{short(c.creator, 6, 6)}</a></dd></div>
            {c.planckAddress && <><div><dt>Quantum address</dt><dd><a className="hex" href={`/measure?q=${c.planckAddress}`}>{short(c.planckAddress, 8, 6)}</a></dd></div>
            <div><dt>Digest</dt><dd className="hex"><Copy text={c.digest} show={short(c.digest, 8, 6)} label="digest" /></dd></div></>}
            <div><dt>Launch transaction</dt><dd><a className="hex" href={explorerTx(c.signature)} target="_blank" rel="noreferrer">{short(c.signature, 6, 6)}</a></dd></div>
          </dl>
        </section>
      </div>
    </div>
  );
}
