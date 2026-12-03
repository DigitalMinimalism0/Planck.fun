'use client';
import { useEffect, useRef, useState } from 'react';
import { Halftone } from '@/viz/Halftone';

/** The coin image, exactly as it was uploaded. If it cannot be loaded, dots drawn from the coin's digest. */
export function Ava({ src, digest, name, size, fill, n, eager }: { src: string; digest: string; name: string; size?: number; fill?: boolean; n?: number; eager?: boolean }) {
  const [bad, setBad] = useState(!src), img = useRef<HTMLImageElement>(null);
  // the image may have failed before React was listening
  useEffect(() => { setBad(!src); const i = img.current; if (i?.complete && i.naturalWidth === 0) setBad(true); }, [src]);
  return (
    <div className={fill ? undefined : 'ava'} style={fill ? { width: '100%', height: '100%' } : { width: size, height: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {bad ? <Halftone digest={digest} n={n ?? (fill ? 34 : 18)} label={name} /> : <img ref={img} src={src} alt={name} loading={eager ? 'eager' : 'lazy'} fetchPriority="low" decoding="async" onError={() => setBad(true)} width={size} height={size} style={fill ? { display: 'block', width: '100%', height: '100%', objectFit: 'cover' } : undefined} />}
    </div>
  );
}
