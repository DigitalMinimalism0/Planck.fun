'use client';
import { useEffect, useMemo, useState } from 'react';
import { spectralLines } from '@planck/crypto';
import { SpectralSignature } from '@/viz/SpectralSignature';
import { Ava } from '@/components/coin/Ava';
import { SealIcon } from '@/components/coin/parts';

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
    const u = URL.createObjectURL(image); let on = true; setUrl(u);
    void image.arrayBuffer().then((b) => crypto.subtle.digest('SHA-256', b)).then((d) => { if (on) setImgHash(hex(d)); });
    return () => { on = false; URL.revokeObjectURL(u); };
  }, [image]);
  return { digest, url };
}

/** The coin as it will stand on the board. */
export function Preview({ name, symbol, url, digest, locked }: { name: string; symbol: string; url: string; digest: string; locked: boolean }) {
  const lines = useMemo(() => spectralLines(digest), [digest]);
  return (
    <div className="stack" style={{ gap: 10 }}>
      <span className="flabel">How it looks on the board</span>
      <div className="plate plate--alone" style={{ pointerEvents: 'none' }}>
        <div className="pic"><Ava src={url} digest={digest} name={url ? 'Your image' : 'A pattern drawn from what you have typed'} fill n={72} /></div>
        <div className="spectrum" style={{ height: 54 }}><SpectralSignature digest={digest} lines={lines} label="Preview of the colour strip" /></div>
        <div className="meta"><div><b className="nm">{name || 'Your coin'}</b><span className="tick">{symbol || 'TICKER'}</span></div><p className="facts2">{locked && <span className="seal"><SealIcon />First buy locked</span>}</p></div>
      </div>
      <p className="hint">The colour strip comes from your coin’s signature. It changes with every letter, and once more when the final address is drawn.</p>
    </div>
  );
}
