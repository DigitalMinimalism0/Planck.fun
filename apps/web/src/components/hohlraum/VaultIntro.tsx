import type { ReactNode } from 'react';
import { Ink } from '@/components/ui/Art';
import { GoodToKnow, HowSteps } from './HowVault';

/** What a visitor without an unlocked key sees: what the vault is, and the one thing to do next. */
export function VaultIntro({ children, title = 'Start with your quantum key' }: { children: ReactNode; title?: string }) {
  return (
    <div className="cols" style={{ marginTop: 0 }}>
      <div className="stack" style={{ gap: 18 }}>
        <section className="card" aria-label={title}><h2>{title}</h2><div style={{ marginTop: 10 }}>{children}</div></section>
        <section className="card" aria-labelledby="vault-how"><h2 id="vault-how">How the vault works</h2><HowSteps /></section>
        <section className="card" aria-labelledby="vault-know"><h2 id="vault-know">Good to know</h2>
          <GoodToKnow />
        </section>
      </div>
      <aside><Ink n="vault" w={900} h={900} alt="A hollow sphere. Light goes in through a small hole and cannot get out." /></aside>
    </div>
  );
}
