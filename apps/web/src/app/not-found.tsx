import Link from 'next/link';
import { Diffraction } from '@/viz/Diffraction';

export const metadata = { title: 'Not found' };
export default function NotFound() {
  return (
    <section className="lost">
      <div className="cv"><Diffraction seed={404} cell={1.6} /></div>
      <h1>The measurement <span className="it">collapsed.</span></h1>
      <div><p className="lead">There is nothing at this address, or there was until you looked.</p><Link href="/" className="btn">Return to the Spectrum</Link></div>
    </section>
  );
}
