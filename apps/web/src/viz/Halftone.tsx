'use client';
import { useEffect, useRef, useState } from 'react';
import { fieldFromDigest, fieldFromImage, halftonePainter, type Field } from './paint/halftone';
import { usePainter } from './react';

/** A coin image redrawn as dots of ink. Falls back to a plain greyscale image, then to a plate drawn from the digest. */
export function Halftone({ src, digest, n = 72, label }: { src: string; digest: string; n?: number; label: string }) {
  const field = useRef<Field | null>({ n, v: new Float32Array(n * n) });
  const [state, setState] = useState<'wait' | 'dots' | 'img'>('wait');
  const ref = usePainter(() => halftonePainter(() => field.current));
  useEffect(() => {
    let on = true;
    const fromDigest = () => { if (on) { field.current = fieldFromDigest(digest, n); setState('dots'); } };
    if (!src) { fromDigest(); return; }
    const load = (cors: boolean) => {
      const img = new Image(); img.decoding = 'async'; if (cors) img.crossOrigin = 'anonymous';
      img.onload = () => { if (!on) return; const f = cors ? fieldFromImage(img, n) : null; if (f) { field.current = f; setState('dots'); } else if (!cors) setState('img'); else load(false); };
      img.onerror = () => { if (!on) return; if (cors && /^https?:/.test(src)) load(false); else fromDigest(); };
      img.src = src;
    };
    load(true);
    return () => { on = false; };
  }, [src, digest, n]);
  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      <canvas ref={ref} role="img" aria-label={label} className={state === 'dots' ? 'bleed' : undefined} style={{ width: '100%', height: '100%' }} hidden={state === 'img'} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {state === 'img' && <img src={src} alt={label} className="photo bleed" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
    </div>
  );
}
