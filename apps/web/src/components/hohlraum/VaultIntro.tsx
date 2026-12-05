import type { ReactNode } from 'react';
import { Print } from '@/components/ui/Art';
import { GoodToKnow, HowSteps } from './HowVault';
import { VaultDemo } from './VaultDemo';

/** What a visitor without an unlocked key sees: what the vault is, and the one thing to do next. */
export function VaultIntro({ children, title = 'Start with your vault key' }: { children: ReactNode; title?: string }) {
  return (
    <div className="cols">
      <div className="stack">
        <VaultDemo />
        <section className="card" aria-label={title}><h2>{title}</h2><div style={{ marginTop: 10 }}>{children}</div></section>
        <section className="card" aria-labelledby="vault-how"><h2 id="vault-how">How the vault works</h2><HowSteps /></section>
        <section className="card" aria-labelledby="vault-know"><h2 id="vault-know">Good to know</h2>
          <GoodToKnow />
        </section>
      </div>
      <aside><div className="artpanel"><Print n="vault" w={540} h={480} eager /></div></aside>
    </div>
  );
}
