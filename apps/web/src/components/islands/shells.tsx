import { ChainIcon } from '@/components/coin/parts';
import { CHAIN_LIST } from '@/lib/chains';
import { IconSpark, IconUpload } from '@/components/icons';
import { KeyIntro } from '@/components/hohlraum/KeyIntro';
import { VaultIntro } from '@/components/hohlraum/VaultIntro';
import { Earn, LookUp, VisitMe, WatchEmpty, WatchPanel } from '@/components/me/parts';

/** What stands in for a desk until its code arrives: the same words in the same places, so nothing moves afterwards. */
export const DeskShell = () => <div aria-busy="true"><VaultIntro><KeyIntro /></VaultIntro></div>;

export const EmitShell = () => (
  <div className="launch" aria-busy="true">
    <div className="card launch-f">
      <div className="chains">{CHAIN_LIST.map((c, i) => <button key={c.id} type="button" disabled role="radio" aria-checked={i === 0}><ChainIcon chain={c.id} size={28} /><span><b>{c.name}</b><small>on {c.pad}</small></span></button>)}</div>
      <div className="who">
        <button type="button" className="drop" disabled><span><IconUpload size={24} /><b>Add picture</b><small>PNG, JPG, GIF, WebP<br />up to 4 MB</small></span></button>
        <div className="stack">
          <div className="field"><label>Name</label><input disabled aria-label="Name" placeholder="Ultraviolet" /></div>
          <div className="field"><label>Ticker</label><input disabled aria-label="Ticker" placeholder="UV" /></div>
        </div>
      </div>
      <details className="more-f"><summary>Description and X link <small>optional</small></summary></details>
      <div className="field"><span className="flabel">Pair</span><div className="pairs"><button type="button" disabled aria-checked="true" role="radio">SOL</button></div><p className="hint">Your coin trades against SOL.</p></div>
      <div className="field"><label>Your first buy <small>optional</small></label><div className="amount"><span className="amt"><input disabled aria-label="Your first buy" placeholder="0" /><b>SOL</b></span></div></div>
    </div>
    <aside className="launch-a"><div className="skel" style={{ height: 148 }} /><div className="card"><div className="skel" style={{ height: 150, marginBottom: 14 }} /><button type="button" className="btn btn--go btn--big btn--wide" disabled><i><IconSpark size={17} /></i>Connect wallet</button></div></aside>
  </div>
);

/** My coins as a visitor sees it. Most people have no wallet connected, so for them nothing changes when the code arrives. */
export const MineShell = () => (
  <div className="stack" style={{ gap: 20 }} aria-busy="true">
    <div className="visit"><VisitMe><button type="button" className="btn btn--go" disabled>Connect wallet</button></VisitMe><LookUp /></div>
    <WatchPanel><WatchEmpty /></WatchPanel>
    <Earn />
  </div>
);
