/** The first lines of the key setup. Rendered on the server too, so the page is readable before the wallet code arrives. */
export function KeyIntro({ onCreate, onImport }: { onCreate?: () => void; onImport?: () => void }) {
  return (
    <div className="stack" style={{ gap: 14 }}>
      <p style={{ margin: 0 }}>Your vault key opens your vault. It is made in this browser and stays here, protected by a password. It takes about a minute: save 24 words, pick three of them, choose a password.</p>
      <div className="row">
        <button type="button" className="btn btn--go" disabled={!onCreate} onClick={onCreate}>Create my key</button>
        <button type="button" className="btn" disabled={!onImport} onClick={onImport}>I already have 24 words</button>
      </div>
      <p className="hint" style={{ margin: 0 }}>You do not need this to launch or trade a coin.</p>
    </div>
  );
}
