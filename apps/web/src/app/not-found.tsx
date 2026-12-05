import Link from 'next/link';
import { Print } from '@/components/ui/Art';

export const metadata = { title: 'Not found' };
export default function NotFound() {
  return (
    <section className="lost">
      <Print n="lost" w={720} h={420} eager />
      <h1>The measurement collapsed.</h1>
      <p>There is nothing at this address.</p>
      <Link href="/" className="btn btn--go">Back to all coins</Link>
    </section>
  );
}
