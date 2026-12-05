import type { ReactNode } from 'react';
import { LINKS, sourceUrl } from '@/lib/links';
import { QUOTES, type Quote } from './quotes';

type Step = { id: keyof typeof QUOTES; where: string; title: string; say: ReactNode; facts: string[] };

const PARTS: { id: string; title: string; intro: string; steps: Step[] }[] = [
  {
    id: 'sign', title: 'Part 1: Sign a coin', intro: 'This part ties your coin to a quantum-safe key before the coin exists. It runs by itself while you fill in the launch form.',
    steps: [
      { id: 'key', where: 'Your browser', title: 'Get a key', say: 'To launch, your browser makes a random signing key by itself. Nothing to write down. The vault needs a key you can get back, so that one comes from 24 words. This code makes the key for vault number “index”.', facts: ['The same words always give the same keys.', 'Every vault number gives a different key.', 'No server takes part.'] },
      { id: 'register', where: 'Your browser, then Solana', title: 'Link a vault key (optional)', say: 'If you have a vault key, you can say in public that it belongs to your wallet. The key signs a statement that names the wallet. The wallet writes a note on Solana that names the key. So nobody can claim your key for their wallet.', facts: ['A launch does not need this.', 'You do it once per wallet.', 'If a wallet wrote several notes, the first one counts.'] },
      { id: 'digest', where: 'Your browser', title: 'Make a fingerprint of the coin', say: 'The creator, the coin address, the name, the ticker and the image go into SHA-256. (On BNB Chain and Robinhood Chain, the chain and the launchpad take the place of the coin address, because the address is made from the signature later.) Out comes a 32-byte fingerprint. Change one letter and the whole fingerprint changes.', facts: ['Each text starts with its length, so letters cannot slide from the name into the ticker.', 'The coin address is in it, so the proof cannot be moved to another coin.', 'The description and the X link are not in it.'] },
      { id: 'sign', where: 'Your browser', title: 'Sign and launch', say: 'The key signs the fingerprint with SLH-DSA, a published US standard (FIPS 205). The signature goes into the coin’s data file. Then your wallet approves a transaction that names this exact file, and pump.fun creates the coin. On Flap and Pons, the coin carries a hash of the signature instead.', facts: ['A signature is 7,856 bytes.', 'The wallet’s normal signature still creates the coin. Ours is a second one, next to it.'] },
      { id: 'check', where: 'Anyone’s browser', title: 'Check a coin', say: 'The Verify page builds the fingerprint again from the coin itself. It does not trust the fingerprint written in the proof. Then it checks the signature against the rebuilt one.', facts: ['A changed name, ticker, image, creator or address fails.', 'It runs in your browser, so you do not have to trust our answer.'] },
    ],
  },
  {
    id: 'vault', title: 'Part 2: Use the vault', intro: 'This part runs in a program on Solana called Hohlraum, German for “hollow space”. It has no owner key and no admin command.',
    steps: [
      { id: 'open', where: 'Solana program', title: 'Open a vault', say: 'A vault’s address comes from the fingerprint of its public key. Opening it only writes down that fingerprint. Anyone may pay for this, because it gives them no power over the vault.', facts: ['No wallet is stored as owner.', 'You can send money to the address before it is opened.'] },
      { id: 'order', where: 'Browser and Solana program', title: 'Write the withdrawal order', say: 'One fingerprint fixes the whole withdrawal: which program, which vault, who is paid, in which coin, how much, and which vault gets the rest. Both sides build it the same way.', facts: ['Change any of these and the signature stops working.', 'So it does not matter who sends the transaction.'] },
      { id: 'once', where: 'Your browser', title: 'Sign it once', say: 'A vault key is safe for only one message. Before it signs, the browser looks for an earlier signature, both in its own notes and on Solana. If it finds a different withdrawal, it refuses.', facts: ['The order is saved before the signature is made.', 'Repeating the same withdrawal is safe.', 'Two browsers using the same words cannot see each other’s notes. Use one.'] },
      { id: 'write', where: 'Solana program', title: 'Upload the signature', say: 'The signature is 2,176 bytes, too big for one Solana transaction. So it is uploaded in pieces to a holding account called a buffer. These lines let you add bytes but never change them.', facts: ['No gaps are allowed.', 'Sending the same piece twice is fine.', 'The last byte starts a 7-day clock, used in the last step.'] },
      { id: 'recover', where: 'Solana program', title: 'Finish the 67 chains', say: 'Think of 67 staircases with 15 steps each. Your signature stands part of the way up every one. The program climbs the rest by hashing. Hashing only goes up: nobody is known to be able to walk back down.', facts: ['64 staircases hold the order. 3 hold a checksum.', 'Moving one staircase up forces a checksum staircase down, which a forger cannot do.', 'The tops, hashed together, must give the vault’s fingerprint.'] },
      { id: 'gate', where: 'Solana program', title: 'Pass the only gate', say: 'Every payout by a withdrawal must pass this check. If the fingerprint matches, the vault is closed for good and remembers which vault comes next. If not, the whole transaction is undone.', facts: ['No other command can pay a person.', 'A closed vault can only send money on to its next vault.'] },
      { id: 'pay', where: 'Solana program', title: 'Pay, then move the rest', say: 'The program pays the person named in the order. What is left goes to the next vault named in the same order. This is the SOL version. The token version does the same for one token.', facts: ['The sender cannot change the recipient, the amount or the next vault.', 'Other tokens wait in the old vault until someone moves them to the next one.', 'A tiny SOL rest may stay behind, because Solana requires a minimum balance.'] },
      { id: 'skip', where: 'Solana program', title: 'Get out if a payment is stuck', say: 'Some tokens can be frozen, so a signed payment might never go through. After 7 days, anyone may skip it. Nobody is paid, the vault closes, and what it holds can move on to your next vault.', facts: ['The signature is still checked.', 'The money can only go to the vault you signed for.', 'A frozen token still has to be unfrozen before it can move.'] },
    ],
  },
];

const FILES: [string, string][] = [
  ['programs/hohlraum/src/lib.rs', 'The vault program: every command, rule and error'],
  ['programs/hohlraum/src/wots.rs', 'The signature check inside the program'],
  ['programs/hohlraum/tests/hohlraum.rs', 'Tests that attack the program: forged, copied and replayed signatures'],
  ['packages/planck-crypto/src/key.ts', 'From 24 words to keys'],
  ['packages/planck-crypto/src/emit.ts', 'Sign a coin and check it'],
  ['packages/planck-crypto/src/register.ts', 'Link a key and a wallet'],
  ['packages/planck-crypto/src/hohlraum.ts', 'The guard that lets a vault sign once'],
  ['packages/planck-crypto/src/wots.ts', 'Make a vault signature'],
];

const NAMES = { rs: 'Rust', ts: 'TypeScript' } as const;

function Source({ q }: { q: Quote }) {
  const name = q.file.split('/').pop()!, lang = NAMES[name.split('.').pop() as 'rs' | 'ts'];
  const pad = Math.min(...q.code.split('\n').filter((l) => l.trim()).map((l) => l.search(/\S/)));
  return (
    <figure className="src">
      <figcaption><span>{name} <small>{lang}</small></span><a className="link" href={sourceUrl(q.file, q.lines)} target="_blank" rel="noreferrer">Lines {q.lines[0]}–{q.lines[1]} on GitHub</a></figcaption>
      <pre tabIndex={0} aria-label={`Source code from ${name}`}>{q.code.split('\n').map((l, i) => <code key={i} data-n={q.lines[0] + i}>{l.slice(pad)}{'\n'}</code>)}</pre>
    </figure>
  );
}

export function Walkthrough() {
  let n = 0;
  return (
    <>
      {PARTS.map((p) => (
        <section className="walk" key={p.id} aria-labelledby={p.id}>
          <div className="sec-h"><h2 id={p.id}>{p.title}</h2></div>
          <p className="walk-in">{p.intro}</p>
          <ol start={n + 1}>
            {p.steps.map((s) => (
              <li key={s.id} id={`step-${s.id}`}>
                <b className="walk-n num" aria-hidden="true">{++n}</b>
                <div className="walk-say"><small>{s.where}</small><h3>{s.title}</h3><p>{s.say}</p><ul>{s.facts.map((f) => <li key={f}>{f}</li>)}</ul></div>
                <Source q={QUOTES[s.id]} />
              </li>
            ))}
          </ol>
        </section>
      ))}
      <section className="walk" aria-labelledby="source">
        <div className="sec-h"><h2 id="source">Read the source</h2><a className="link" href={LINKS.source} target="_blank" rel="noreferrer">Open the code on GitHub</a></div>
        <p className="walk-in">Every code block above is an exact copy. Its link opens the same lines in one fixed version, so the line numbers stay right.</p>
        <ul className="files">{FILES.map(([f, t]) => <li key={f}><a href={sourceUrl(f)} target="_blank" rel="noreferrer"><code>{f}</code><span>{t}</span></a></li>)}</ul>
      </section>
    </>
  );
}
