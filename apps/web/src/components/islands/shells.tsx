import { IconUpload } from '@/components/icons';
import { KeyIntro } from '@/components/hohlraum/KeyIntro';
import { VaultIntro } from '@/components/hohlraum/VaultIntro';

/** What stands in for a desk until its code arrives: the same words in the same places, so nothing moves afterwards. */
export const DeskShell = () => <div aria-busy="true"><VaultIntro><KeyIntro /></VaultIntro></div>;

const Field = ({ label, note, area, hint }: { label: string; note: string; area?: boolean; hint?: string }) => (
  <div className="field">
    <label>{label} <small>{note}</small></label>
    {area ? <textarea rows={3} disabled aria-label={label} placeholder={hint} /> : <input disabled aria-label={label} placeholder={hint} />}
  </div>
);

export const EmitShell = () => (
  <div className="launch" aria-busy="true">
    <ol className="steps" aria-label="Steps">{['Your coin', 'First buy', 'Sign and launch'].map((t, i) => <li key={t} aria-current={i === 0 ? 'step' : undefined}><i>{i + 1}</i>{t}</li>)}</ol>
    <div className="cols" style={{ marginTop: 0 }}>
      <div className="card"><div className="stack">
        <button type="button" className="drop" disabled><span className="sq"><IconUpload size={26} /></span><span><b style={{ fontWeight: 600 }}>Choose an image</b><span className="hint" style={{ display: 'block' }}>Click, drop or paste. PNG, JPEG, WebP or GIF, up to 4 MB.</span></span></button>
        <div className="two"><Field label="Name" note="0/32" hint="Ultraviolet" /><Field label="Ticker" note="0/10" hint="UV" /></div>
        <Field label="Description" note="optional" area hint="What is it about?" /><Field label="X link" note="optional" hint="https://x.com/yourcoin" />
        <button type="button" className="btn btn--go btn--big btn--wide" disabled>Continue</button>
      </div></div>
      <aside><div className="stack" style={{ gap: 10 }}><span className="flabel">How it looks on the board</span><div className="skel" style={{ height: 236 }} /><p className="hint" style={{ minHeight: 63 }} /></div></aside>
    </div>
  </div>
);
