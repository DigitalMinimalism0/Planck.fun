import Link from 'next/link';
import type { ReactNode } from 'react';
import { VaultDemo } from '@/components/hohlraum/VaultDemo';
import { IconVerify } from '@/components/icons';
import { LINKS, sourceUrl } from '@/lib/links';
import { Bench } from './Bench';
import { CopyBtn, Stepper } from './parts';
import { QUOTES, type Quote } from './quotes';
import { Stairs } from './Stairs';

/** A step says one thing in a paragraph. What follows it depends on the step: figures, a list, a warning, or something to try. */
interface Step {
  id: keyof typeof QUOTES; where: string; title: string; short?: string; say: ReactNode;
  spec?: [string, ReactNode][]; facts?: string[]; note?: ReactNode; warn?: ReactNode; more?: ReactNode; demo?: ReactNode;
}

const SIGN: Step[] = [
  {
    id: 'key', where: 'Your browser', title: 'Get a key',
    say: 'To launch, your browser makes a random signing key by itself. There is nothing to write down. The vault needs a key you can get back, so that one comes from 24 words. The code here makes the key for vault number “index”.',
    spec: [['Launch key', 'Random. Stays in this browser.'], ['Vault key', 'From 24 words. The same words always give the same keys.'], ['Each vault', 'Its own key, by its number.'], ['Servers', 'None takes part.']],
  },
  {
    id: 'register', where: 'Your browser, then Solana', title: 'Link a vault key',
    say: 'If you have a vault key, you can say in public that it belongs to your wallet. The key signs a statement that names the wallet. The wallet writes a note on Solana that names the key. So nobody can claim your key for their wallet.',
    note: <><b>Optional.</b> A launch does not need this. You do it once per wallet. If a wallet wrote several notes, the first one counts.</>,
  },
  {
    id: 'digest', where: 'Your browser', title: 'Make a fingerprint',
    say: 'The creator, the coin address, the name, the ticker and the image go into SHA-256. Out comes a 32-byte fingerprint. Try it on the right.',
    facts: ['The coin address is in it, so the proof cannot be moved to another coin.', 'The description and the X link are not in it.', 'On BNB Chain and Robinhood Chain, the chain and the launchpad take the place of the coin address, because that address is made from the signature later.'],
    demo: <Bench />,
  },
  {
    id: 'sign', where: 'Your browser', title: 'Sign and launch',
    say: 'The key signs the fingerprint. The signature goes into the coin’s data file. Then your wallet approves a transaction that names this exact file, and pump.fun creates the coin. On Flap and Pons, the coin carries a hash of the signature instead.',
    spec: [['Scheme', 'SLH-DSA-SHA2-128s'], ['Standard', 'FIPS 205, United States'], ['Signature', '7,856 bytes'], ['Public key', '32 bytes']],
    note: 'The wallet’s normal signature still creates the coin. Ours is a second one, next to it.',
  },
  {
    id: 'check', where: 'Anyone’s browser', title: 'Check a coin',
    say: 'The Verify page builds the fingerprint again from the coin itself. It does not trust the fingerprint written in the proof. Then it checks the signature against the rebuilt one.',
    facts: ['A changed name, ticker, image, creator or address fails.', 'It runs in your browser, so you do not have to trust our answer.'],
    more: <Link href="/measure" className="btn btn--small"><IconVerify size={15} />Verify a coin</Link>,
  },
];

const VAULT: { phase: string; steps: Step[] }[] = [
  {
    phase: 'Set up', steps: [
      { id: 'open', where: 'Solana program', title: 'Open a vault', short: 'The address comes from the key. Nobody is written down as owner.', say: 'A vault’s address comes from the fingerprint of its public key. Opening it only writes down that fingerprint. Anyone may pay for this, because it gives them no power over the vault.', facts: ['No wallet is stored as owner.', 'You can send money to the address before it is opened.'] },
    ],
  },
  {
    phase: 'Sign', steps: [
      { id: 'order', where: 'Browser and program', title: 'Write the withdrawal order', short: 'One fingerprint fixes who is paid, how much, and where the rest goes.', say: 'One fingerprint fixes the whole withdrawal. Both sides build it the same way. Change any part and the signature stops working, so it does not matter who sends the transaction.', spec: [['Program', 'Which program runs it'], ['Vault', 'Which vault pays'], ['Recipient', 'Who is paid'], ['Token', 'In which coin'], ['Amount', 'How much'], ['Next vault', 'Where the rest goes']] },
      { id: 'once', where: 'Your browser', title: 'Sign it once', short: 'The browser refuses a second, different signature.', say: 'A vault key is safe for only one message. Before it signs, the browser looks for an earlier signature, both in its own notes and on Solana. If it finds a different withdrawal, it refuses. The order is saved before the signature is made, and repeating the same withdrawal is safe.', warn: 'Two browsers using the same words cannot see each other’s notes. Use one.' },
    ],
  },
  {
    phase: 'On Solana', steps: [
      { id: 'write', where: 'Solana program', title: 'Upload the signature', short: '2,176 bytes, in pieces. Bytes can be added, never changed.', say: 'The signature is 2,176 bytes, too big for one Solana transaction. So it is uploaded in pieces to a holding account called a buffer. These lines let you add bytes but never change them.', facts: ['No gaps are allowed.', 'Sending the same piece twice is fine.', 'The last byte starts a 7-day clock, used in the last step.'] },
      { id: 'recover', where: 'Solana program', title: 'Finish the 67 chains', short: 'The program climbs the rest of every staircase.', say: 'Think of 67 staircases with 15 steps each. Your signature stands part of the way up every one. The program climbs the rest by hashing. Hashing only goes up. The tops, hashed together, must give the vault’s fingerprint.', demo: <Stairs /> },
      { id: 'gate', where: 'Solana program', title: 'Pass the only gate', short: 'A match closes the vault for good. Anything else undoes the transaction.', say: 'Every payout by a withdrawal must pass this check. If the fingerprint matches, the vault is closed for good and remembers which vault comes next. If not, the whole transaction is undone.', facts: ['No other command can pay a person.', 'A closed vault can only send money on to its next vault.'] },
      { id: 'pay', where: 'Solana program', title: 'Pay, then move the rest', short: 'The recipient is paid. What is left goes to the next vault.', say: 'The program pays the person named in the order. What is left goes to the next vault named in the same order. This is the SOL version. The token version does the same for one token.', facts: ['The sender cannot change the recipient, the amount or the next vault.', 'Other tokens wait in the old vault until someone moves them to the next one.', 'A tiny SOL rest may stay behind, because Solana requires a minimum balance.'] },
    ],
  },
  {
    phase: 'If it is stuck', steps: [
      { id: 'skip', where: 'Solana program', title: 'Get out after 7 days', short: 'Anyone may skip a payment that can never go through.', say: 'Some tokens can be frozen, so a signed payment might never go through. After 7 days, anyone may skip it. Nobody is paid, the vault closes, and what it holds can move on to your next vault. The signature is still checked, and the money can only go to the vault you signed for.', warn: 'A frozen token still has to be unfrozen before it can move.' },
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
  const lines = q.code.split('\n').map((l) => l.slice(pad));
  return (
    <figure className="src">
      <figcaption><span>{name} <small>{lang}</small></span><span className="src-do"><CopyBtn text={lines.join('\n')} /><a className="link" href={sourceUrl(q.file, q.lines)} target="_blank" rel="noreferrer">Lines {q.lines[0]}–{q.lines[1]} on GitHub</a></span></figcaption>
      <pre tabIndex={0} aria-label={`Source code from ${name}`}>{lines.map((l, i) => <code key={i} data-n={q.lines[0] + i}>{l}{'\n'}</code>)}</pre>
    </figure>
  );
}

function Say({ s }: { s: Step }) {
  return (
    <div className="st-say">
      <p>{s.say}</p>
      {s.spec && <dl className="st-spec">{s.spec.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      {s.facts && <ul>{s.facts.map((f) => <li key={f}>{f}</li>)}</ul>}
      {s.note && <p className="note">{s.note}</p>}
      {s.warn && <p className="note note--warn">{s.warn}</p>}
      {s.more}
    </div>
  );
}

export function Walkthrough() {
  let n = 0;
  return (
    <>
      <section className="walk" aria-labelledby="sign">
        <div className="sec-h"><h2 id="sign">Part 1: Sign a coin</h2><p>Five steps tie your coin to a quantum-safe key before the coin exists. They run by themselves while you fill in the launch form.</p></div>
        <Stepper label="Steps to sign a coin" steps={SIGN.map(({ id, title, where }) => ({ id, title, where }))}>
          {SIGN.map((s) => (
            <div key={s.id} className="st-grid" data-demo={s.demo ? '' : undefined}>
              <div><p className="st-where">{s.where}</p><h3>{s.title}</h3><Say s={s} /></div>
              <div className="st-show">{s.demo}<Source q={QUOTES[s.id]} /></div>
            </div>
          ))}
        </Stepper>
      </section>

      <section className="walk" aria-labelledby="vault">
        <div className="sec-h"><h2 id="vault">Part 2: Use the vault</h2><p>The vault is a program on Solana called Hohlraum, German for “hollow space”. It has no owner key and no admin command. First see what it does, then how.</p></div>
        <VaultDemo />
        <h3 className="walk-sub">What the program does, step by step</h3>
        <div className="tl">
          {VAULT.map((p) => (
            <div className="tl-phase" key={p.phase}>
              <p className="tl-name">{p.phase}</p>
              <div>
                {p.steps.map((s) => (
                  <details key={s.id} id={`step-${s.id}`} name="vault-steps" open={++n === 1 || undefined}>
                    <summary><b className="num">{n}</b><span><strong>{s.title}</strong><small>{s.short}</small></span><em>{s.where}</em></summary>
                    <div className="tl-body" data-demo={s.demo ? '' : undefined}><Say s={s} />{s.demo}<Source q={QUOTES[s.id]} /></div>
                  </details>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="walk" aria-labelledby="source">
        <div className="sec-h"><h2 id="source">Read the source</h2><p>Every code block above is an exact copy. Its link opens the same lines in one fixed version, so the line numbers stay right. <a className="a" href={LINKS.source} target="_blank" rel="noreferrer">Open the code on GitHub</a></p></div>
        <ul className="files">{FILES.map(([f, t]) => <li key={f}><a href={sourceUrl(f)} target="_blank" rel="noreferrer"><code>{f}</code><span>{t}</span></a></li>)}</ul>
      </section>
    </>
  );
}
