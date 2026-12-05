'use client';
import { useEffect, useRef, useState } from 'react';

/** The picture of a pair. If it cannot be loaded, its first letter. */
export function PairIcon({ pair, size = 20 }: { pair: { image: string; symbol: string }; size?: number }) {
  const [bad, setBad] = useState(''), img = useRef<HTMLImageElement>(null);
  useEffect(() => { const i = img.current; if (i?.complete && i.naturalWidth === 0) setBad(pair.image); }, [pair.image]);
  return (
    <span className={pair.image.startsWith('/chains/') ? 'pairicon pairicon--mark' : 'pairicon'} style={{ width: size, height: size, fontSize: size * 0.44 }} aria-hidden="true">
      {pair.symbol.slice(0, 1)}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {pair.image && bad !== pair.image && <img ref={img} src={pair.image} alt="" width={size} height={size} loading="lazy" onError={() => setBad(pair.image)} />}
    </span>
  );
}
