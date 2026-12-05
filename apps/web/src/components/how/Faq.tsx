'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { IconCross, IconSearch } from '@/components/icons';

const GROUPS = ['Launching', 'Money', 'The vault', 'The signature'] as const;
type Group = (typeof GROUPS)[number];

/** `text` is what the search looks through; `a` is what is shown. */
const QA: { g: Group; q: string; text: string; a?: ReactNode }[] = [
  { g: 'Launching', q: 'Do I need to know anything about quantum computers?', text: 'No. You connect a wallet, pick an image and a name, and approve once.' },
  { g: 'Launching', q: 'Do I need a key to launch?', text: 'No. Your browser makes a signing key by itself and keeps it on this device. It only ever signs coins, so nothing is lost if it disappears. Your next coin simply gets a new one.' },
  { g: 'Launching', q: 'Which chains can I use?', text: 'Three. Solana, where coins launch on pump.fun. BNB Chain, where they launch on Flap. Robinhood Chain, where they launch on Pons. You need a wallet that works on the chain, and a little of its own coin: SOL, BNB or ETH.' },
  { g: 'Launching', q: 'Is a launch the same on all three?', text: 'For you, almost. On Solana and BNB Chain a coin starts on a price curve and later moves to the open market. On Robinhood Chain it trades on the open market from the first second. The vault works on Solana only.' },
  { g: 'Launching', q: 'What can I pair a coin with?', text: 'On BNB Chain with BNB, on Robinhood Chain with ETH. On Solana with SOL, USDC, tokenised stocks and other tokens that pump.fun accepts. There, if you make a first buy, you still pay in SOL. The site swaps it for you through Jupiter. Every coin can be bought and sold here with the coin of its chain.' },
  { g: 'Money', q: 'Who gets the creator fees?', text: 'This site takes nothing. On pump.fun you get every creator fee. On Pons you get 70% of the 1% fee on each trade. Flap shares its fees with the holders of the coin. On Flap and Pons you can also set a small trade tax, which goes to you. Claim under My coins; Flap pays a tax by itself.', a: <>This site takes nothing. On pump.fun you get every creator fee. On Pons you get 70% of the 1% fee on each trade. Flap shares its fees with the holders of the coin. On Flap and Pons you can also set a small trade tax, which goes to you. Claim under <Link className="a" href="/me">My coins</Link>; Flap pays a tax by itself.</> },
  { g: 'Money', q: 'What does it cost?', text: 'The network and the launchpad charge their own fees. Pons takes 0.0005 ETH for a launch. The platform fee, if there is one, is shown before you launch. The vault charges nothing.' },
  { g: 'The vault', q: 'What is the vault key?', text: 'A second secret, made from 24 words, for people who want the vault. It opens your vault. If you link it to your wallet, it signs your coins too.' },
  { g: 'The vault', q: 'What if I lose my 24 words?', text: 'As long as you remember the password, the key still works in this browser. If both are gone, the key is gone, and whatever is in its vaults stays there for good. Your coins and your wallet are not affected. Nobody can reset it.' },
  { g: 'The vault', q: 'Why does the vault address change?', text: 'Each vault can sign only once. After a withdrawal, the rest moves to a new vault, and the old one is closed. The site does this for you. Old addresses still work: what arrives there can be moved on.' },
  { g: 'The signature', q: 'Is my coin itself safe from quantum computers?', text: 'No. The coin, its trading and your wallet still depend on the normal signatures of their chain. The signature proves who made the coin. The vault protects what you put into it.' },
  { g: 'The signature', q: 'What is the strip of blue cells on every coin?', text: 'A picture of the digest that was signed. Each cell is one of its 64 digits. Change one letter of the name and the whole strip changes.' },
  { g: 'The signature', q: 'Why the name Planck?', text: 'In 1900 Max Planck found that energy comes in whole portions, called quanta. That was the start of quantum physics.' },
];

export function Faq() {
  const [g, setG] = useState<Group | null>(null), [find, setFind] = useState('');
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = QA.filter((x) => (!g || x.g === g) && words.every((w) => `${x.q} ${x.text}`.toLowerCase().includes(w)));
  return (
    <div className="faq">
      <div className="faq-ctl">
        <div className="faq-g" role="group" aria-label="Topic">
          <button type="button" aria-pressed={!g} onClick={() => setG(null)}>All <small className="num">{QA.length}</small></button>
          {GROUPS.map((n) => <button key={n} type="button" aria-pressed={g === n} onClick={() => setG(g === n ? null : n)}>{n} <small className="num">{QA.filter((x) => x.g === n).length}</small></button>)}
        </div>
        <label className="search"><IconSearch size={16} /><span className="sr-only">Search the questions</span><input type="search" value={find} placeholder="Search the questions" onChange={(e) => setFind(e.target.value)} />{find && <button type="button" className="wipe" aria-label="Clear the search" onClick={() => setFind('')}><IconCross size={14} /></button>}</label>
      </div>
      {/* While searching, the answers are open: the match is usually in the answer. */}
      {shown.map((x) => <details key={x.q} open={words.length > 0 || undefined}><summary><span>{x.q}</span>{!g && <small>{x.g}</small>}</summary><p>{x.a ?? x.text}</p></details>)}
      {!shown.length && <p className="faq-none">No question matches. <button type="button" className="link" onClick={() => { setFind(''); setG(null); }}>Show all</button></p>}
      <p className="sr-only" role="status">{shown.length} of {QA.length} questions shown</p>
    </div>
  );
}
