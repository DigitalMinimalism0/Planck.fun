import { Dot } from '@/components/ui/Art';

/** The first lines of the key setup. Rendered on the server too, so the page is readable before the wallet code arrives. */
export function KeyIntro({ onCreate, onImport }: { onCreate?: () => void; onImport?: () => void }) {
  return (
    <div className="stack" style={{ gap: 14 }}>
      <p style={{ margin: 0 }}>Your quantum key signs your coins and opens your vault. It is made in this browser and stays here, protected by a password. Takes about a minute.</p>
      <div className="three"><p><Dot n="key" /><span>The site makes 24 secret words for you.</span></p><p><Dot n="time" /><span>You write them down and prove it.</span></p><p><Dot n="vault" /><span>Your vault is ready.</span></p></div>
      <div className="row">
        <button type="button" className="btn btn--go" disabled={!onCreate} onClick={onCreate}>Create my key</button>
        <button type="button" className="btn" disabled={!onImport} onClick={onImport}>I already have 24 words</button>
      </div>
    </div>
  );
}
