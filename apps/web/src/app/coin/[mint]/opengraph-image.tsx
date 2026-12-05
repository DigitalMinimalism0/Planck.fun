import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { marketCapText } from '@/components/coin/text';
import { MARK } from '@/components/icons';
import { CHAINS } from '@/lib/chains';
import { cidOf } from '@/lib/config';
import { getCoin } from '@/lib/server/coins';
import { readListedImage, readOwn } from '@/lib/server/ipfs';

export const alt = 'A coin on Planck.fun';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const revalidate = 300;

const BLUE = '#1B1FB0', PALE = '#D5D8FF';
const font = (f: string) => readFile(join(process.cwd(), 'assets/fonts', f));
let fonts: Promise<{ name: string; data: Buffer; weight: 500 | 600; style: 'normal' }[]> | undefined;
const loadFonts = () => (fonts ??= Promise.all([
  font('inter-tight-latin-500-normal.woff').then((data) => ({ name: 'Inter Tight', data, weight: 500 as const, style: 'normal' as const })),
  font('inter-tight-latin-600-normal.woff').then((data) => ({ name: 'Inter Tight', data, weight: 600 as const, style: 'normal' as const })),
  font('geist-mono-latin-500-normal.woff').then((data) => ({ name: 'Geist Mono', data, weight: 500 as const, style: 'normal' as const })),
]).catch((e) => { fonts = undefined; throw e; }));

/** The coin's picture as a PNG the renderer can read, whatever was uploaded. Null when it cannot be had. */
async function picture(url: string): Promise<string | null> {
  try {
    const cid = cidOf(url);
    let bytes: Uint8Array | undefined;
    if (cid) bytes = ((await readOwn(cid)) ?? (await readListedImage(cid)))?.bytes;
    else if (/^https:\/\//.test(url)) {
      const r = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (r.ok && Number(r.headers.get('content-length') ?? 0) <= 4_000_000) bytes = new Uint8Array(await r.arrayBuffer());
    }
    if (!bytes || bytes.length > 4_000_000) return null;
    const { default: sharp } = await import('sharp');
    const png = await sharp(bytes, { limitInputPixels: 40_000_000 }).resize(528, 528, { fit: 'cover' }).png().toBuffer();
    return `data:image/png;base64,${png.toString('base64')}`;
  } catch { return null; }
}

const Mark = ({ s }: { s: number }) => (
  <svg viewBox="-0.6 -1.3 7.2 7.6" width={s} height={s} shapeRendering="crispEdges">{MARK.map(([x, y, k], i) => <rect key={i} x={x} y={y} width={k} height={k} fill="#fff" />)}</svg>
);

/** The card that shows when a coin is shared: its picture, name, worth, and the strip of its signature. */
export default async function Image({ params }: { params: Promise<{ mint: string }> }) {
  const c = await getCoin((await params).mint), f = await loadFonts();
  const digest = (c?.digest ?? '').padEnd(64, '0'), hex = (i: number) => parseInt(digest[i % 64], 16) || 0;
  const pic = c ? await picture(c.imageUrl) : null, name = c?.name ?? 'Planck.fun', cap = c ? marketCapText(c) : '—';
  const big = name.length > 24 ? 50 : name.length > 15 ? 64 : 80, ch = c?.change24h ?? null;
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '52px 56px 0', background: BLUE, color: '#fff', fontFamily: 'Inter Tight', position: 'relative' }}>
        {/* a mosaic that belongs to this coin alone */}
        <div style={{ position: 'absolute', left: 0, top: 0, width: 1200, height: 630, display: 'flex', flexWrap: 'wrap' }}>
          {Array.from({ length: 98 }, (_, i) => { const v = hex(i * 7 + 3); return <div key={i} style={{ width: i % 14 === 13 ? 30 : 90, height: 90, background: '#fff', opacity: v > 10 ? (v - 10) * 0.018 : 0 }} />; })}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}><Mark s={50} /><div style={{ fontSize: 40, fontWeight: 600, letterSpacing: '-0.04em' }}>Planck</div></div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 44 }}>
          {pic
            // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
            ? <img src={pic} width={264} height={264} style={{ borderRadius: 14 }} />
            : <div style={{ width: 264, height: 264, borderRadius: 14, background: '#fff', display: 'flex', flexWrap: 'wrap', padding: 20 }}>{Array.from({ length: 64 }, (_, i) => { const x = i % 8, y = Math.floor(i / 8), v = hex(y * 4 + (x < 4 ? x : 7 - x)); return <div key={i} style={{ width: 28, height: 28, background: BLUE, opacity: v < 6 ? 0 : 0.3 + (v / 15) * 0.7 }} />; })}</div>}
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
            <div style={{ fontSize: big, fontWeight: 500, letterSpacing: '-0.045em', lineHeight: 1.04, display: 'flex', overflow: 'hidden', maxHeight: big * 2.1 }}>{name}</div>
            {c && <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 16 }}>
              <div style={{ fontFamily: 'Geist Mono', fontSize: 32, color: PALE, letterSpacing: '-0.03em' }}>{c.symbol}</div>
              <div style={{ fontSize: 26, color: PALE }}>{`on ${CHAINS[c.chain].name}`}</div>
              {c.planckAddress !== '' && <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 14px 6px 10px', borderRadius: 6, background: '#fff', color: BLUE, fontSize: 24, fontWeight: 600 }}>
                <svg viewBox="0 0 24 24" width={24} height={24}><path d="m5.5 12.5 4 4 9-9" fill="none" stroke={BLUE} strokeWidth={3} strokeLinecap="square" /></svg>Signed
              </div>}
            </div>}
            {c && cap !== '—' && <div style={{ display: 'flex', alignItems: 'baseline', gap: 16, marginTop: 26 }}>
              <div style={{ fontFamily: 'Geist Mono', fontSize: 58, letterSpacing: '-0.04em' }}>{cap}</div>
              <div style={{ fontSize: 26, color: PALE }}>market cap</div>
              {ch !== null && <div style={{ fontFamily: 'Geist Mono', fontSize: 30, color: ch < 0 ? '#FFA3AE' : '#86F0BA' }}>{`${ch < 0 ? '−' : '+'}${(Math.abs(ch) * 100).toFixed(Math.abs(ch) >= 1 ? 0 : 1)}%`}</div>}
            </div>}
          </div>
        </div>
        {/* the signed digest, one cell per hex digit, as on the coin's card */}
        <div style={{ display: 'flex', height: 34, margin: '0 -56px', background: 'rgba(255,255,255,.08)' }}>
          {c?.planckAddress ? Array.from({ length: 64 }, (_, i) => <div key={i} style={{ width: 18.75, height: 34, display: 'flex' }}><div style={{ width: 16, height: 34, background: '#fff', opacity: hex(i) > 1 ? hex(i) / 15 : 0 }} /></div>) : null}
        </div>
      </div>
    ),
    { ...size, fonts: f },
  );
}
