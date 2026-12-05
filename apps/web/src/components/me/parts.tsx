import Link from 'next/link';
import type { FormEventHandler, ReactNode } from 'react';
import { ChainIcon } from '@/components/coin/parts';
import { IconSearch, IconStar } from '@/components/icons';
import { Print } from '@/components/ui/Art';
import type { ChainId } from '@/lib/chains';

/** The parts of My coins that need no wallet code. The page shows them at once, and the live page uses the same ones. */

const EARN: { chain: ChainId; pad: string; text: string }[] = [
  { chain: 'solana', pad: 'Solana, on pump.fun', text: 'The creator fee of every trade of your coin. It waits for you here until you claim it.' },
  { chain: 'bsc', pad: 'BNB Chain, on Flap', text: 'The trade tax you pick when you launch, sent to your wallet by itself.' },
  { chain: 'robinhood', pad: 'Robinhood Chain, on Pons', text: '70% of the 1% fee on every trade, plus any trade tax you pick. Claim it here.' },
];
export const Earn = () => (
  <section aria-labelledby="earn"><h2 id="earn" className="h-sec">What you earn as a creator</h2>
    <ul className="earn">{EARN.map((x) => <li key={x.chain} className="card"><ChainIcon chain={x.chain} size={28} /><b>{x.pad}</b><span>{x.text}</span></li>)}</ul>
  </section>
);

/** The card that asks for a wallet. `children` is the button. */
export const VisitMe = ({ children }: { children: ReactNode }) => (
  <div className="panel visit-me"><Print n="pinch" w={360} h={240} eager /><div><h2>Your coins and fees</h2><p>Connect the wallet you launch with. You see every coin you made, and claim what they earned.</p>{children}</div></div>
);

/** Look up what any wallet launched. Without `onSubmit` it is the still copy that stands in until the code arrives. */
export function LookUp({ value = '', busy, error, onChange, onSubmit }: { value?: string; busy?: boolean; error?: string | null; onChange?: (v: string) => void; onSubmit?: FormEventHandler<HTMLFormElement> }) {
  const live = !!onSubmit;
  return (
    <form className="card visit-look" onSubmit={onSubmit}>
      <h2>Look up any wallet</h2>
      <p className="dim small" style={{ margin: '0 0 12px' }}>See what a wallet launched here, on any chain. No connection needed.</p>
      <div className="field"><div className="row" style={{ flexWrap: 'nowrap' }}>
        <input id={live ? 'who' : undefined} aria-label="Wallet address" value={value} readOnly={!live} onChange={(e) => onChange?.(e.target.value)} placeholder="Wallet address" autoComplete="off" spellCheck={false} maxLength={44} style={{ flex: 1, minWidth: 0 }} />
        <button className="btn btn--go" style={{ minHeight: 44 }} disabled={!live || busy || !value.trim()}><IconSearch size={16} />{busy ? 'Looking…' : 'Look up'}</button>
      </div></div>
      {error && <p className="err" role="alert">{error}</p>}
    </form>
  );
}

export const WatchPanel = ({ kept, children }: { kept?: boolean; children: ReactNode }) => (
  <section className="panel" aria-labelledby="watch"><div className="ctl"><h2 id="watch">Coins you watch</h2>{kept && <span className="dim small">Kept in this browser</span>}</div>{children}</section>
);
export const WatchEmpty = () => (
  <div className="empty empty--s"><IconStar size={26} /><h3>Nothing on your list yet</h3><p>Press the star on a coin to keep it here. No wallet needed: the list stays in this browser.</p><Link href="/" className="btn">Look at the coins</Link></div>
);
