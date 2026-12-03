import Link from 'next/link';
import { Plate } from '@/viz/Plate';

export const metadata = { title: 'Not found' };
export default function NotFound() {
  return (
    <section className="lost">
      <Plate art="cloud" />
      <h1>The measurement collapsed.</h1>
      <div><p>There is nothing at this address.</p><Link href="/" className="btn btn--go">Back to all coins</Link></div>
    </section>
  );
}
