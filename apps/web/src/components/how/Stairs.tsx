'use client';
import { useEffect, useState, type PointerEvent } from 'react';
import { IconCheck, IconCross, IconPlay } from '@/components/icons';

/** 64 digits of the digest, then the 3 checksum digits: the same rule as wotsDigits in @planck/crypto. */
function digitsOf(hex: string): number[] {
  const d = [...hex].map((c) => parseInt(c, 16));
  const sum = d.reduce((n, x) => n + 15 - x, 0);
  return [...d, (sum >> 8) & 15, (sum >> 4) & 15, sum & 15];
}
async function sha(text: string): Promise<string> {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`planck.fun/demo/order\n${text}`));
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
}

const SIGNED = 'Pay 1 SOL to my new wallet', FORGED = 'Pay 100 SOL to the thief';
const FIRST = '3e290653a6c3b466c64143f588ba0260394cd46f93fae432b90e9adcc912c285', FIRST_FORGED = '0d4c2279f076c7a206c80819631fd8e759898f1e4b33a046848e543503b1cc49';
const CW = 9, CH = 7, GAP = 8, W = 67 * CW + GAP, H = 16 * CH;
const x = (i: number) => i * CW + (i >= 64 ? GAP : 0), y = (level: number) => (15 - level) * CH;

/** The 67 staircases of one vault signature: check it, or try to turn it into a signature for another order. */
export function Stairs({ first = FIRST, firstForged = FIRST_FORGED }: { first?: string; firstForged?: string }) {
  const [mode, setMode] = useState<'check' | 'forge'>('check');
  const [text, setText] = useState(FORGED), [signed] = useState(() => digitsOf(first)), [want, setWant] = useState(() => digitsOf(firstForged));
  const [climb, setClimb] = useState(0), [run, setRun] = useState(false), [over, setOver] = useState(-1);
  useEffect(() => { let on = true; void sha(text).then((h) => on && setWant(digitsOf(h))); return () => { on = false; }; }, [text]);
  useEffect(() => {
    if (!run) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setClimb(15); setRun(false); return; }
    const t = setInterval(() => setClimb((c) => { if (c >= 15) { clearInterval(t); setRun(false); return 15; } return c + 1; }), 70);
    return () => clearInterval(t);
  }, [run]);
  const forge = mode === 'forge', same = text === SIGNED;
  const down = forge && !same ? signed.filter((s, i) => want[i] < s).length : 0, up = forge && !same ? signed.filter((s, i) => want[i] > s).length : 0;
  const done = climb >= 15;
  const point = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W;
    setOver(Math.max(0, Math.min(66, Math.floor((px >= 64 * CW ? px - GAP : px) / CW))));
  };
  const cells = [];
  for (let i = 0; i < 67; i++) for (let l = 0; l < 16; l++) {
    const s = signed[i], w = want[i];
    let k = l <= s ? 'you' : !forge && l <= s + climb ? 'prog' : 'none';
    if (forge && !same) { if (w < s && l > w && l <= s) k = 'down'; else if (w > s && l > s && l <= w) k = 'up'; }
    cells.push(<rect key={`${i}-${l}`} x={x(i)} y={y(l)} width={CW - 1.4} height={CH - 1.4} data-k={k} />);
  }
  const say = over < 0 ? null : forge && !same
    ? want[over] < signed[over] ? `signed at step ${signed[over]}, the new order needs step ${want[over]}: ${signed[over] - want[over]} back down. Not possible.` : want[over] > signed[over] ? `signed at step ${signed[over]}, the new order needs step ${want[over]}: anyone can hash ${want[over] - signed[over]} up.` : `the same step, ${signed[over]}, in both orders.`
    : `your key walked ${signed[over]} of 15 steps. The program walks the other ${15 - signed[over]}.`;
  return (
    <div className="stairs">
      <div className="stairs-top">
        <div className="seg seg--s" role="group" aria-label="What to try">
          <button type="button" aria-pressed={!forge} onClick={() => setMode('check')}>Check a signature</button>
          <button type="button" aria-pressed={forge} onClick={() => { setMode('forge'); setClimb(0); setRun(false); }}>Try to forge one</button>
        </div>
        {forge
          ? <div className="field"><label htmlFor="st-f">The order a thief wants instead</label><input id="st-f" value={text} maxLength={48} autoComplete="off" spellCheck={false} onChange={(e) => setText(e.target.value)} /></div>
          : <p className="stairs-order"><small>The order you signed</small><span className="num">{SIGNED}</span></p>}
      </div>
      <svg className="stairs-g" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Sixty-seven staircases of fifteen steps. Sixty-four hold the order, three hold the checksum." onPointerMove={point} onPointerLeave={() => setOver(-1)}>
        {over >= 0 && <rect className="stairs-col" x={x(over) - 0.7} y={0} width={CW} height={H} />}
        {cells}
      </svg>
      <div className="stairs-key">
        <span><i data-k="you" />Walked by your key</span>
        {forge ? <><span><i data-k="up" />Thief can hash up</span><span><i data-k="down" />Thief must walk back</span></> : <span><i data-k="prog" />Walked by the program</span>}
        <span className="stairs-sum">64 for the order · 3 for the checksum</span>
      </div>
      <p className="stairs-over num" aria-hidden="true">{over < 0 ? 'Point at a staircase.' : `${over < 64 ? `Staircase ${over + 1}` : `Checksum ${over - 63}`}: ${say}`}</p>
      {forge ? (
        <p className={`demo-say ${same ? 'demo-say--ok' : 'demo-say--no'}`} role="status">
          {same ? <IconCheck size={16} /> : <IconCross size={16} />}
          <span>{same ? 'The same order gives the same signature. Repeating it is safe.' : <>The thief can hash <b>{up}</b> staircases up. <b>{down}</b> would have to go back down, and no one is known to be able to walk a hash backwards. One such staircase is enough to stop the forgery, and the checksum makes sure there always is one.</>}</span>
        </p>
      ) : (
        <div className="stairs-run">
          <button type="button" className="btn btn--go btn--small" disabled={run} onClick={() => { setClimb(0); setRun(true); }}><IconPlay size={14} />{done ? 'Run it again' : 'Run the program’s check'}</button>
          <p className={`demo-say${done ? ' demo-say--ok' : ''}`} role="status">{done && <IconCheck size={16} />}<span>{done ? 'All 67 tops are reached. Hashed together they give the vault’s fingerprint, so the order is paid.' : 'Your signature stands part of the way up every staircase. The program climbs the rest.'}</span></p>
        </div>
      )}
      <p className="hint">A demo: the order is hashed as a line of text here. The digits, the checksum and the rule are the real ones.</p>
    </div>
  );
}
