'use client';
import { useEffect, useState } from 'react';
import { Sig } from './Sig';

const FIRST = 'Ultraviolet', FIRST_DIGEST = '679635672e2b2a54b1ed70d3f5d83f3c37e6fe086bbbc7350b1e96df707967ff';
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');

/** Type a name and see the cells move: the same drawing as the strip under a coin, from a hash of what is typed. */
export function SigPlay() {
  const [text, setText] = useState(FIRST), [digest, setDigest] = useState(FIRST_DIGEST);
  useEffect(() => {
    let on = true;
    void crypto.subtle.digest('SHA-256', new TextEncoder().encode(`planck.fun/play\n${text}`)).then((d) => { if (on) setDigest(hex(d)); });
    return () => { on = false; };
  }, [text]);
  return (
    <div className="play">
      <div className="field"><label htmlFor="play">Try it: change one letter</label><input id="play" value={text} maxLength={32} autoComplete="off" spellCheck={false} onChange={(e) => setText(e.target.value)} /></div>
      <div className="play-sig"><Sig digest={digest} rows={4} label="Cells drawn from a hash of the name you typed" /></div>
      <p className="hint">Every cell follows from every letter. Nobody can change a signed coin without changing its pattern.</p>
    </div>
  );
}
