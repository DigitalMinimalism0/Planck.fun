import type { Metadata } from 'next';
import { DeskIsland } from '@/components/islands';
import { publicConfig } from '@/lib/config';
import { Cavity } from '@/viz/Cavity';

export const metadata: Metadata = { title: 'Hohlraum', description: 'A sealed cavity on Solana. It holds value, and opens only to a hash-based signature.' };

export default function HohlraumPage() {
  return (
    <>
      {!publicConfig.audited && <div className="banner" role="note"><strong style={{ fontWeight: 400 }}>This program has not been audited.</strong><span>Put in only what you can afford to lose.</span></div>}
      <section className="dark hr-hero">
        <div className="cv"><Cavity /></div>
        <h1 className="fraktur">Hohlraum</h1>
        <p className="lead">A Hohlraum is a sealed cavity. Planck studied the light inside one. Ours holds value, and opens only to a hash.</p>
      </section>
      <div className="wrap" style={{ padding: 'clamp(36px, 5vw, 84px) var(--gutter)' }}>
        <div className="two" style={{ fontSize: 'clamp(19px, 1.6vw, 24px)', lineHeight: 1.42 }}>
          <p style={{ margin: 0 }}><span style={{ fontFamily: 'var(--display)', fontSize: '1.7em', lineHeight: 1.05, display: 'block', marginBottom: 8 }}>The phrase is the only recovery.</span>There is no account, no support desk and no reset. Whoever has the 24 words has the vaults. If nobody has them, the vaults stay closed.</p>
          <p style={{ margin: 0 }}><span style={{ fontFamily: 'var(--display)', fontSize: '1.7em', lineHeight: 1.05, display: 'block', marginBottom: 8 }}>Never sign twice.</span>Each vault is good for one signature. A second, different one would let a stranger forge a third. This page refuses to make it. Do not use the same phrase in two browsers at once.</p>
        </div>
      </div>
      <DeskIsland />
    </>
  );
}
