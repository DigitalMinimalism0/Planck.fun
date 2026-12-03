import type { Metadata } from 'next';
import { Dot } from '@/components/ui/Art';
import { SpectrumTry } from '@/viz/SpectrumTry';
import { MeasureDesk } from '@/components/measure/MeasureDesk';

export const metadata: Metadata = { title: 'Verify a coin', description: 'Check the quantum signature of a coin in your own browser.' };

export default function MeasurePage() {
  return (
    <div className="wrap page">
      <div className="page-head"><h1>Verify a coin</h1><p>Paste an address. Your browser reads the files and the chain, then checks the signature by itself.</p><Dot n="verify" size={264} /></div>
      <div className="cols" style={{ marginTop: 0 }}>
      <MeasureDesk />
      <aside><section className="card" aria-labelledby="what">
        <h2 id="what">What gets checked</h2>
        <ul className="doc" style={{ margin: '10px 0 0', paddingLeft: '1.2em', listStyle: 'disc', maxWidth: 'none' }}>
          <li>Is the coin real, and who created it?</li>
          <li>Did a quantum-safe key sign exactly this name, ticker and image?</li>
          <li>Is that key linked to the creator’s wallet, and was it linked first?</li>
          <li>Are tokens of this coin locked in a vault?</li>
        </ul>
        <p className="dim small" style={{ margin: '12px 0 0' }}>A valid signature shows who approved the coin. It does not show that the coin is worth anything.</p>
      </section></aside>
      </div>
      <div style={{ marginTop: 40 }}><SpectrumTry /></div>
    </div>
  );
}
