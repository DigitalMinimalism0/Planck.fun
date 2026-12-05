'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { Sig } from '@/components/coin/Sig';
import { IconCheck, IconCross, IconKey, IconReset, IconThief, IconVault, IconWallet } from '@/components/icons';

/** Made-up addresses and a made-up signature. Nothing in the demo touches a chain. */
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const fake = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => B58[b % 58]).join('');
const hex = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');

interface Step { button: string; say: string; good: boolean | null }
const STEPS: Step[] = [
  { button: 'Put 4 SOL in the vault', say: 'Your wallet has 10 SOL. Your vault is empty.', good: null },
  { button: 'A thief steals your wallet', say: 'You moved 4 SOL into vault 1. Your wallet paid the fee, nothing more.', good: true },
  { button: 'The thief tries to take the 4 SOL', say: 'Someone now has your wallet. Can they reach the vault?', good: null },
  { button: 'You take out 1 SOL with your vault key', say: 'Refused. The vault only opens with your vault key. The thief has your wallet, not your key.', good: false },
  { button: 'Try the same signature again', say: 'Your key signed once. 1 SOL went to a new, safe wallet of yours. The other 3 SOL moved on to vault 2, at a new address. Vault 1 is closed.', good: true },
  { button: '', say: 'Refused. Vault 1 is closed, and a signature works only once. A copy of it is worth nothing.', good: false },
];

/** The vault in six clicks: what it protects against, and why each vault is used once. */
export function VaultDemo() {
  const [at, setAt] = useState(0), [seed, setSeed] = useState(0);
  // Made in the browser after the first paint, so the server and the browser show the same page.
  const [a, setA] = useState({ wallet: '····', v1: '····', v2: '····', sig: '8'.repeat(64) });
  useEffect(() => setA({ wallet: fake(44), v1: fake(44), v2: fake(44), sig: hex() }), [seed]);
  const s = STEPS[at], stolen = at >= 2, signed = at >= 4;
  const wallet = at === 0 ? 10 : 6, v1 = at === 0 ? 0 : signed ? 0 : 4;
  return (
    <section className="card demo" aria-labelledby="demo-h">
      <div className="demo-top">
        <div><h2 id="demo-h">See how the vault works</h2><p className="dim small">Six clicks, no wallet and no money. Nothing here is real.</p></div>
        <span className="tag">Demo</span>
      </div>
      <div className="demo-board">
        <Box icon={<IconWallet size={18} />} name="Your wallet" address={a.wallet} sol={wallet} state={stolen ? 'stolen' : 'ok'} note={stolen ? 'Stolen' : 'Yours'} />
        <Box icon={<IconVault size={18} />} name="Vault 1" address={a.v1} sol={v1} state={signed ? 'closed' : at === 3 ? 'held' : 'ok'} note={signed ? 'Closed for good' : at === 3 ? 'Held' : at ? 'Locked' : 'Empty'} />
        <Box icon={<IconVault size={18} />} name="Vault 2" address={a.v2} sol={signed ? 3 : 0} state={signed ? 'ok' : 'off'} note={signed ? 'Locked' : 'Not used yet'} />
      </div>
      <div className={`demo-key${signed ? ' demo-key--on' : ''}`}>
        <IconKey size={18} /><span><b>Your vault key</b> {signed ? 'signed once. That part of the key is now used up.' : 'stays in your browser. It has never signed.'}</span>
        <div className="demo-sig" aria-hidden="true"><Sig digest={signed ? a.sig : '8'.repeat(64)} rows={2} /></div>
      </div>
      <p className={`demo-say${s.good === true ? ' demo-say--ok' : s.good === false ? ' demo-say--no' : ''}`} role="status">
        {s.good !== null && (s.good ? <IconCheck size={16} /> : <IconCross size={16} />)}
        {at === 2 && <IconThief size={16} />}<span>{s.say}</span>
      </p>
      <div className="row">
        {s.button && <button type="button" className="btn btn--go" onClick={() => setAt(at + 1)}>{s.button}</button>}
        {at > 0 && <button type="button" className="btn" onClick={() => { setAt(0); setSeed(seed + 1); }}><IconReset size={16} />Start over</button>}
        <span className="demo-n num" aria-hidden="true">{at + 1}/{STEPS.length}</span>
      </div>
    </section>
  );
}

function Box({ icon, name, address, sol, state, note }: { icon: ReactNode; name: string; address: string; sol: number; state: 'ok' | 'held' | 'stolen' | 'closed' | 'off'; note: string }) {
  return (
    <div className="demo-box" data-s={state}>
      <p className="demo-name">{icon}<b>{name}</b></p>
      <p className="demo-sol num">{sol}<small>SOL</small></p>
      <p className="demo-addr mono">{address.slice(0, 4)}…{address.slice(-4)}</p>
      <span className="demo-note">{note}</span>
    </div>
  );
}
