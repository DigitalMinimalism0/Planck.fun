'use client';
import { useEffect, useRef, useState } from 'react';

/** DexScreener embed. Loaded only when the reader gets near it; the plain link always works. */
export function Chart({ mint }: { mint: string }) {
  const ref = useRef<HTMLDivElement>(null), [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: '200px' });
    io.observe(el); return () => io.disconnect();
  }, []);
  return (
    <div ref={ref}>
      {near ? <iframe className="chart" title="Price chart on DexScreener" loading="lazy" sandbox="allow-scripts allow-same-origin allow-popups" src={`https://dexscreener.com/solana/${mint}?embed=1&theme=light&trades=0&info=0`} /> : <div className="chart" style={{ background: 'none' }} />}
      <p className="figcap">No chart yet, or it does not load? <a href={`https://dexscreener.com/solana/${mint}`} target="_blank" rel="noreferrer">Open it on DexScreener</a>.</p>
    </div>
  );
}
