'use client';
import { useEffect, useRef, useState } from 'react';
import { fieldFromDigest, halftonePainter, type Field } from './paint/halftone';
import { usePainter } from './react';

/** A plate of ink dots grown from the digest, for a coin whose image is missing. */
export function Halftone({ digest, n = 72, label }: { digest: string; n?: number; label: string }) {
  const field = useRef<Field | null>({ n, v: new Float32Array(n * n) });
  const [ready, setReady] = useState(false);
  const [printed, setPrinted] = useState(false); // a card that changes its place must not be printed again
  const ref = usePainter(() => halftonePainter(() => field.current));
  useEffect(() => { field.current = fieldFromDigest(digest, n); setReady(true); }, [digest, n]);
  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <canvas ref={ref} role="img" aria-label={label} className={ready && !printed ? 'bleed' : undefined} onAnimationEnd={() => setPrinted(true)} style={{ width: '100%', height: '100%' }} />
    </div>
  );
}
