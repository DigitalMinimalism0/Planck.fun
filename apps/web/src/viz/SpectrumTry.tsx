'use client';
import type { SpectralLine } from '@planck/crypto';
import { useEffect, useId, useState } from 'react';
import { SpectralSignature } from './SpectralSignature';

type Light = { digest: string; lines: SpectralLine[] };
async function light(text: string): Promise<Light> {
  const [{ spectralLines }, d] = await Promise.all([import('@planck/crypto'), crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))]);
  const digest = [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { digest, lines: spectralLines(digest) };
}

/** Type a name and watch its light. A toy: a real coin's strip also covers its ticker, image, address and creator. */
export function SpectrumTry() {
  const id = useId(), [name, setName] = useState('Candle'), [l, setL] = useState<Light>({ digest: '', lines: [] });
  useEffect(() => { let on = true; light(name).then((x) => { if (on) setL(x); }, () => {}); return () => { on = false; }; }, [name]);
  return (
    <section className="dark try" aria-labelledby={`${id}t`}>
      <div className="try-top">
        <h2 id={`${id}t`}>Change one letter, <span className="it">every line moves.</span></h2>
        <div className="try-in"><label htmlFor={`${id}i`}>Try a name</label><input id={`${id}i`} value={name} onChange={(e) => setName(e.target.value)} maxLength={32} autoComplete="off" spellCheck={false} /></div>
      </div>
      <div className="try-strip"><SpectralSignature digest={l.digest} lines={l.lines} scale label="Coloured lines drawn from the name you typed" /></div>
      <p>This strip uses only the name. A real coin’s strip also covers its ticker, image, address and creator.</p>
    </section>
  );
}
