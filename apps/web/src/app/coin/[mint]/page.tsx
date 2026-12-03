import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Chart } from '@/components/coin/Chart';
import { marketCapText } from '@/components/coin/text';
import { toView } from '@/components/coin/view';
import { TradeIsland } from '@/components/islands';
import { Verify } from '@/components/measure/Record';
import { SealMark } from '@/components/site/chrome';
import { Copy } from '@/components/ui/bits';
import { explorerAccount, explorerTx, short, units } from '@/components/ui/format';
import { getCoin } from '@/lib/server/coins';
import { EnergyLevels } from '@/viz/EnergyLevels';
import { Halftone } from '@/viz/Halftone';
import { SpectralSignature } from '@/viz/SpectralSignature';

export const revalidate = 15;
type Props = { params: Promise<{ mint: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const c = await getCoin((await params).mint);
  if (!c) return { title: 'Not found' };
  const title = `${c.name} (${c.symbol})`, description = c.description || `${c.name}, signed with a post-quantum key${c.sealed ? ' and sealed in a Hohlraum' : ''}.`;
  return { title, description, alternates: { canonical: `/coin/${c.mint}` }, openGraph: { title: `${title} — Planck.fun`, description, type: 'website', images: ['/og.png'] }, twitter: { card: 'summary_large_image', title: `${title} — Planck.fun`, description, images: ['/og.png'] } };
}

export default async function CoinPage({ params }: Props) {
  const raw = await getCoin((await params).mint);
  if (!raw) notFound();
  const c = toView(raw), m = c.market;
  const x = c.twitter && /^https:\/\/(www\.)?(x|twitter)\.com\//i.test(c.twitter) ? c.twitter : null;
  return (
    <>
      <header className="coin-top">
        <div className="pic"><Halftone src={c.imageUrl} digest={c.digest} n={104} label={`${c.name}, drawn in halftone`} /></div>
        <div>
          <h1 style={{ fontSize: c.name.length > 16 ? 'clamp(46px, 7.4vw, 140px)' : undefined }}>{c.name}</h1>
          <p className="mono dim" style={{ margin: '18px 0 14px', fontSize: 17 }}>{c.symbol}</p>
          {c.description && <p className="lead" style={{ margin: '0 0 16px', maxWidth: '28em', overflowWrap: 'anywhere' }}>{c.description}</p>}
          <div className="row">
            {c.sealed && <SealMark>Dev buy sealed</SealMark>}
            <a href={`https://pump.fun/coin/${c.mint}`} target="_blank" rel="noreferrer">pump.fun</a>
            {x && <a href={x} target="_blank" rel="noreferrer">X</a>}
            <a href={explorerTx(c.signature)} target="_blank" rel="noreferrer">Transaction</a>
          </div>
        </div>
      </header>

      <section className="dark sig" aria-label="Spectral signature">
        <SpectralSignature digest={c.digest} lines={c.lines} scale />
        <p className="figcap"><b>Fig. 2 —</b>{c.lines.length} lines from the digest of {c.name}. Another name, image, mint or creator would give other lines.</p>
      </section>

      <div className="coin-body">
        <div style={{ display: 'grid', gap: 'clamp(48px, 6vw, 96px)', minWidth: 0 }}>
          <Verify mint={c.mint} />
          <section aria-labelledby="facts"><h2 id="facts">Particulars</h2>
            <dl className="dl" style={{ borderTop: '1px solid var(--ink)' }}>
              <div><dt>Mint</dt><dd className="hex"><Copy text={c.mint} label="mint" /></dd></div>
              <div><dt>Emitted</dt><dd><time dateTime={c.createdAt}>{new Date(c.createdAt).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' })} UTC</time></dd></div>
              <div><dt>Creator</dt><dd className="hex"><a href={explorerAccount(c.creator)} target="_blank" rel="noreferrer">{short(c.creator, 8, 8)}</a></dd></div>
              <div><dt>Planck address</dt><dd className="hex"><a href={`/measure?q=${c.planckAddress}`}>{c.planckAddress}</a></dd></div>
              <div><dt>Digest</dt><dd className="hex"><Copy text={c.digest} show={`${c.digest.slice(0, 20)}…${c.digest.slice(-8)}`} label="digest" /></dd></div>
              <div><dt>Seal</dt><dd>{c.sealed && c.vaultPda ? <>{c.sealedAmount ? `${units(c.sealedAmount, 6, 0)} ${c.symbol} sent to ` : 'Sent to '}<a className="hex" href={explorerAccount(c.vaultPda)} target="_blank" rel="noreferrer">{short(c.vaultPda, 6, 6)}</a></> : 'The dev buy was not sealed'}</dd></div>
            </dl>
          </section>
        </div>
        <aside className="trade" aria-label="Market">
          <div className="ladder" style={{ marginBottom: 34 }}>
            <EnergyLevels progress={m?.progress ?? null} graduated={m?.graduated ?? false} width={150} height={240} labels />
            <div>
              <p className="dim it" style={{ margin: 0 }}>Market cap</p>
              <p className="num" style={{ fontFamily: 'var(--display)', fontSize: 'clamp(46px, 4.6vw, 80px)', lineHeight: 1, letterSpacing: '-.02em', margin: '0 0 18px' }}>{marketCapText(c)}</p>
              <p className="dim it" style={{ margin: 0 }}>{m ? (m.graduated ? 'Graduated' : `Level ${Math.min(9, Math.floor(m.progress * 10))} of 10, ${(m.progress * 100).toFixed(1)} % of the curve`) : 'The curve could not be read just now.'}</p>
            </div>
          </div>
          <div className="coin-trade"><TradeIsland mint={c.mint} symbol={c.symbol} graduated={m?.graduated ?? false} /></div>
        </aside>
      </div>

      <section className="wrap" style={{ paddingTop: 'clamp(48px, 6vw, 100px)' }} aria-labelledby="chart"><h2 id="chart" className="h-sec">Price</h2><Chart mint={c.mint} /></section>
    </>
  );
}
