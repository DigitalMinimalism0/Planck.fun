'use client';
import { useEffect, useState } from 'react';
import { Ava } from '@/components/coin/Ava';
import { ChainTag, Locked, PairTag, Steps } from '@/components/coin/parts';
import { Sig } from '@/components/coin/Sig';
import type { ChainId } from '@/lib/chains';
import type { Pair } from '@/lib/types';

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');

/** A digest for the preview. Not the real one (that needs the mint), but it moves with every input in the same way. */
export function usePreview(name: string, symbol: string, image: File | null) {
  const [digest, setDigest] = useState('0'.repeat(64)), [imgHash, setImgHash] = useState(''), [url, setUrl] = useState('');
  useEffect(() => {
    let on = true;
    void crypto.subtle.digest('SHA-256', new TextEncoder().encode(`planck.fun/preview\n${name}\n${symbol}\n${imgHash}`)).then((d) => { if (on) setDigest(hex(d)); });
    return () => { on = false; };
  }, [name, symbol, imgHash]);
  useEffect(() => {
    if (!image) { setUrl(''); setImgHash(''); return; }
    const u = URL.createObjectURL(image);
    let on = true;
    setUrl(u);
    void image.arrayBuffer().then((b) => crypto.subtle.digest('SHA-256', b)).then((d) => { if (on) setImgHash(hex(d)); });
    return () => { on = false; URL.revokeObjectURL(u); };
  }, [image]);
  return { digest, url };
}

/** The coin as it will stand on the board. */
export function Preview({ name, symbol, url, digest, locked, pair, chain }: { name: string; symbol: string; url: string; digest: string; locked: boolean; pair: Pair | null; chain: ChainId }) {
  return (
    <div className="coin coin--still">
      <div className="coin-top">
        <div className="coin-pic"><Ava src={url} digest={digest} name={url ? 'Your image' : 'A pattern drawn from what you have typed'} fill /></div>
        <div className="coin-id">
          <h2>{name || 'Your coin'}</h2>
          <p><ChainTag chain={chain} /><span className="tick">{symbol || 'TICKER'}</span><PairTag pair={pair} /></p>
          <p className="tags"><span className="dim">now</span>{locked && <Locked />}</p>
        </div>
      </div>
      <div className="coin-bar">{chain === 'robinhood' ? <span className="dim">Open market</span> : <><Steps progress={0} graduated={false} /><span className="num">0%</span></>}</div>
      <div className="coin-sig"><Sig digest={digest} /></div>
    </div>
  );
}
