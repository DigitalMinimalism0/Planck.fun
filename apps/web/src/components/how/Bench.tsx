'use client';
import { useEffect, useRef, useState } from 'react';
import { Sig } from '@/components/coin/Sig';
import { IconReset } from '@/components/icons';

/**
 * The digest of a coin, built the way emitDigest builds it. The creator, the coin address and the image are made up;
 * the name and the ticker are whatever is typed.
 */
const enc = new TextEncoder();
const TAG = enc.encode('planck.fun/emit/v1\n'), IMAGE = 'ipfs://bafy-demo-picture';
const CREATOR = Uint8Array.from({ length: 32 }, (_, i) => (i * 37 + 11) & 255), MINT = Uint8Array.from({ length: 32 }, (_, i) => (i * 91 + 5) & 255);
const sized = (s: string) => { const b = enc.encode(s); return [Uint8Array.of(b.length >> 8, b.length & 255), b]; };
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');

export async function coinDigest(name: string, ticker: string): Promise<string> {
  const parts = [TAG, CREATOR, MINT, ...sized(name), ...sized(ticker), ...sized(IMAGE)];
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0; for (const p of parts) { all.set(p, at); at += p.length; }
  return hex(await crypto.subtle.digest('SHA-256', all));
}

const NAME = 'Ultraviolet', TICKER = 'UV', FIRST = '51d9a2bada7af0ecbe6973223d47275086e8dae01769c8b254408aea89c330df';

export function Bench({ first = FIRST }: { first?: string }) {
  const [name, setName] = useState(NAME), [ticker, setTicker] = useState(TICKER);
  const [d, setD] = useState({ now: first, was: first }), [slid, setSlid] = useState(false), last = useRef(first);
  useEffect(() => {
    let on = true;
    void coinDigest(name, ticker).then((now) => { if (on && now !== last.current) { setD({ now, was: last.current }); last.current = now; } });
    return () => { on = false; };
  }, [name, ticker]);
  const changed = [...d.now].filter((c, i) => c !== d.was[i]).length;
  const nb = enc.encode(name).length, tb = enc.encode(ticker).length;
  const parts: [string, number, string?][] = [['Tag', TAG.length], ['Creator', 32], ['Coin address', 32], ['Name', 2 + nb, 'you'], ['Ticker', 2 + tb, 'you'], ['Image', 2 + IMAGE.length]];
  const slide = () => { if (name.length < 2) return; setTicker((name.slice(-1) + ticker).slice(0, 10)); setName(name.slice(0, -1)); setSlid(true); };
  return (
    <div className="bench">
      <div className="bench-in">
        <div className="field"><label htmlFor="b-name">Name</label><input id="b-name" value={name} maxLength={32} autoComplete="off" spellCheck={false} onChange={(e) => { setName(e.target.value); setSlid(false); }} /></div>
        <div className="field"><label htmlFor="b-tick">Ticker</label><input id="b-tick" className="mono" value={ticker} maxLength={10} autoComplete="off" spellCheck={false} onChange={(e) => { setTicker(e.target.value); setSlid(false); }} /></div>
      </div>
      <div className="bench-bytes" role="img" aria-label={`What is hashed: ${parts.map(([n, b]) => `${n}, ${b} bytes`).join('; ')}.`}>
        {parts.map(([n, b, you]) => <span key={n} style={{ flexGrow: b }} data-you={you}><b>{n}</b><small className="num">{you || n === 'Image' ? `2 + ${b - 2}` : b}</small></span>)}
      </div>
      <p className="bench-arrow num" aria-hidden="true">SHA-256 ↓</p>
      <p className="bench-hex num" aria-label={`Fingerprint ${d.now}`}>{[...d.now].map((c, i) => <span key={i} data-ch={c !== d.was[i] || undefined}>{c}</span>)}</p>
      <div className="bench-sig"><Sig digest={d.now} rows={2} label="The strip drawn from this fingerprint" /></div>
      <p className="bench-say" role="status">
        {slid ? <>The letters still read <b className="num">{name}{ticker}</b> when joined. The fingerprint changed anyway, because each text starts with its length.</>
          : changed ? <><b className="num">{changed} of 64</b> digits changed with your last edit.</> : <>Type in a field. About 60 of the 64 digits change with every letter.</>}
      </p>
      <div className="row">
        <button type="button" className="btn btn--small" onClick={slide} disabled={name.length < 2 || ticker.length >= 10}>Slide a letter into the ticker</button>
        {(name !== NAME || ticker !== TICKER) && <button type="button" className="btn btn--small" onClick={() => { setName(NAME); setTicker(TICKER); setSlid(false); }}><IconReset size={14} />Reset</button>}
      </div>
    </div>
  );
}
