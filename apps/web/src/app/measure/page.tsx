import type { Metadata } from 'next';
import { MeasureDesk } from '@/components/measure/MeasureDesk';

export const metadata: Metadata = { title: 'Measure', description: 'Check a coin or a Planck address in your own browser. Every step is printed.' };

export default function MeasurePage() {
  return (
    <>
      <header className="open"><h1>Measure</h1><span className="fraktur" lang="de">Messen</span></header>
      <div className="measure">
        <div>
          <p className="lead" style={{ margin: '0 0 22px', maxWidth: '28em' }}>Enter a coin and your browser repeats the whole proof: the metadata, the digest, the signature, the key, the wallet behind it. Enter an h1 address to see who has claimed it.</p>
          <MeasureDesk />
        </div>
        <figure style={{ margin: 0 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/plates/plate-spectroscope-ink.webp" width={1200} height={1200} alt="Engraving of a prism spectroscope spreading a beam across a scale" className="bleed" loading="lazy" style={{ display: 'block', width: '124%', maxWidth: 'none', margin: '-18% -12% -14%' }} />
          <figcaption className="figcap"><b>Fig. 4 —</b>A result that nobody else can repeat is only a report.</figcaption>
        </figure>
      </div>
    </>
  );
}
