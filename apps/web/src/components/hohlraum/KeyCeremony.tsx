'use client';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { usePlanckKey } from '@/lib/client/planck-key';
import { Copy, Measuring, useAction } from '@/components/ui/bits';

const MIN = 10;

/** Create, import, unlock. Used on /hohlraum and inline on /emit. */
export function KeyCeremony({ compact }: { compact?: boolean }) {
  const k = usePlanckKey();
  const [mode, setMode] = useState<'choose' | 'create' | 'import'>('choose');
  // Leave the form as soon as a key exists, so an old phrase can never reappear.
  useEffect(() => { if (k.status === 'unlocked') setMode('choose'); }, [k.status]);
  if (k.status === 'loading') return <Measuring />;
  if (k.status === 'locked') return <Unlock />;
  if (k.status === 'unlocked') return compact ? null : <Holding />;
  if (mode === 'create') return <Create onCancel={() => setMode('choose')} />;
  if (mode === 'import') return <Import onCancel={() => setMode('choose')} />;
  return (
    <div>
      <p className="lead" style={{ marginTop: 0 }}>A Planck key is 32 random bytes, kept as 24 words. It signs your coins and it alone can open your vaults.</p>
      <p>It is made in this browser, encrypted with a password, and never leaves it. The words are the only way to recover it.</p>
      <div className="row" style={{ marginTop: 24 }}>
        <button type="button" className="btn btn--solid" onClick={() => setMode('create')}>Create a Planck key</button>
        <button type="button" className="btn" onClick={() => setMode('import')}>Import a phrase</button>
      </div>
    </div>
  );
}

function pickThree(): number[] {
  const all = Array.from({ length: 24 }, (_, i) => i), r = crypto.getRandomValues(new Uint32Array(3));
  return Array.from(r, (v) => all.splice(v % all.length, 1)[0]).sort((a, b) => a - b);
}

function Create({ onCancel }: { onCancel: () => void }) {
  const k = usePlanckKey(), a = useAction();
  const [phrase, setPhrase] = useState<string | null>(null), [written, setWritten] = useState(false), [stage, setStage] = useState<'words' | 'check'>('words'), [err, setErr] = useState<string | null>(null);
  const [answers, setAnswers] = useState(['', '', '']), [p1, setP1] = useState(''), [p2, setP2] = useState(''), [tried, setTried] = useState(false);
  const asked = useMemo(pickThree, [phrase]);
  const words = useMemo(() => phrase?.split(' ') ?? [], [phrase]);
  const reveal = () => { try { setPhrase(k.create().phrase); setErr(null); } catch (e) { setErr(e instanceof Error ? e.message : 'Try again.'); } };

  if (!phrase) return (
    <div>
      <p className="lead" style={{ marginTop: 0 }}>The next screen shows 24 words, once. Have pen and paper ready, and make sure nobody can see your screen.</p>
      <ul style={{ margin: 0, paddingLeft: '1.1em', listStyle: 'square' }}>
        <li>Anyone with the words can open your vaults.</li>
        <li>If you lose the words and forget the password, nobody can help you. There is no reset.</li>
      </ul>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="row" style={{ marginTop: 24 }}><button type="button" className="btn btn--solid" onClick={reveal}>Show the 24 words</button><button type="button" className="link" onClick={onCancel}>Not now</button></div>
    </div>
  );

  if (stage === 'words') return (
    <div>
      <p className="lead" style={{ marginTop: 0 }}>Write these down, in order. They will not be shown again.</p>
      <ol className="phrase" aria-label="Recovery phrase">{words.map((w, i) => <li key={i}>{w}</li>)}</ol>
      <label className="toggle" style={{ borderBottom: 0 }}><span><b>I have written all 24 words on paper</b></span><input type="checkbox" checked={written} onChange={(e) => setWritten(e.target.checked)} /></label>
      <div className="row" style={{ marginTop: 10 }}><button type="button" className="btn btn--solid" disabled={!written} onClick={() => setStage('check')}>Hide them and continue</button><button type="button" className="link" onClick={onCancel}>Discard this key</button></div>
    </div>
  );

  const ok = asked.map((w, i) => answers[i].trim().toLowerCase() === words[w]);
  const submit = (e: FormEvent) => { e.preventDefault(); setTried(true); if (!ok.every(Boolean) || p1.length < MIN || p1 !== p2) return; void a.run(async () => { await k.confirm(phrase, p1); setPhrase(null); }); };
  return (
    <form onSubmit={submit} noValidate>
      <p className="lead" style={{ marginTop: 0 }}>Three words from your paper, and a password for this browser.</p>
      <div className="two" style={{ gap: '0 40px', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
        {asked.map((w, i) => (
          <div className="field" key={w}>
            <label htmlFor={`w${w}`}>Word {w + 1}</label>
            <input id={`w${w}`} value={answers[i]} autoComplete="off" autoCapitalize="none" spellCheck={false} aria-invalid={tried && !ok[i]} onChange={(e) => setAnswers((s) => s.map((v, j) => (j === i ? e.target.value : v)))} />
            {tried && !ok[i] && <p className="err">This is not word {w + 1}.</p>}
          </div>
        ))}
      </div>
      <PasswordPair p1={p1} p2={p2} setP1={setP1} setP2={setP2} tried={tried} />
      {a.error && <p className="err" role="alert">{a.error}</p>}
      <div className="row" style={{ marginTop: 24 }}>
        <button className="btn btn--solid" disabled={a.busy}>{a.busy ? 'Encrypting…' : 'Keep this key'}</button>
        <button type="button" className="link" onClick={() => { setWritten(false); setStage('words'); }}>I need to see the words again</button>
      </div>
    </form>
  );
}

function PasswordPair({ p1, p2, setP1, setP2, tried }: { p1: string; p2: string; setP1: (s: string) => void; setP2: (s: string) => void; tried: boolean }) {
  return (
    <>
      <div className="two" style={{ gap: '0 40px' }}>
        <div className="field"><label htmlFor="pw1">Password</label><input id="pw1" type="password" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} />{tried && p1.length < MIN && <p className="err">At least {MIN} characters.</p>}</div>
        <div className="field"><label htmlFor="pw2">Password, again</label><input id="pw2" type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} />{tried && p1 !== p2 && <p className="err">The two do not match.</p>}</div>
      </div>
      <p className="hint">The password only unlocks the copy in this browser. If you forget it, you need the 24 words.</p>
    </>
  );
}

function Import({ onCancel }: { onCancel: () => void }) {
  const k = usePlanckKey(), a = useAction();
  const [phrase, setPhrase] = useState(''), [p1, setP1] = useState(''), [p2, setP2] = useState(''), [tried, setTried] = useState(false);
  const n = phrase.trim() ? phrase.trim().split(/\s+/).length : 0;
  const submit = (e: FormEvent) => { e.preventDefault(); setTried(true); if (n !== 24 || p1.length < MIN || p1 !== p2) return; void a.run(async () => { await k.importPhrase(phrase, p1); setPhrase(''); }); };
  return (
    <form onSubmit={submit} noValidate>
      <div className="field"><label htmlFor="phrase">Your 24 words <span className="count">{n} / 24</span></label>
        <textarea id="phrase" rows={3} value={phrase} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => setPhrase(e.target.value)} />
        {tried && n !== 24 && <p className="err">A Planck phrase has 24 words.</p>}
      </div>
      <p className="hint">If this key was used in another browser, close it there. Two browsers must never sign for the same vault.</p>
      <PasswordPair p1={p1} p2={p2} setP1={setP1} setP2={setP2} tried={tried} />
      {a.error && <p className="err" role="alert">{a.error}</p>}
      <div className="row" style={{ marginTop: 24 }}><button className="btn btn--solid" disabled={a.busy}>{a.busy ? 'Deriving…' : 'Import this key'}</button><button type="button" className="link" onClick={onCancel}>Not now</button></div>
    </form>
  );
}

function Unlock() {
  const k = usePlanckKey(), a = useAction(), [pw, setPw] = useState('');
  return (
    <div>
      {k.address && <p className="hex" style={{ marginTop: 0 }}><Copy text={k.address} label="Planck address" /></p>}
      <form onSubmit={(e) => { e.preventDefault(); if (pw) void a.run(async () => { await k.unlock(pw); setPw(''); }); }}>
        <div className="field"><label htmlFor="unlock">Password</label><input id="unlock" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></div>
        {a.error && <p className="err" role="alert">{a.error}</p>}
        <div className="row" style={{ marginTop: 20 }}><button className="btn btn--solid" disabled={a.busy || !pw}>{a.busy ? 'Deriving…' : 'Unlock'}</button><Forget /></div>
        <p className="hint">Unlocking takes a few seconds on purpose. Forgot the password? Forget this key, then import your 24 words.</p>
      </form>
    </div>
  );
}

function Holding() {
  const k = usePlanckKey();
  return (
    <div>
      <dl className="dl" style={{ borderTop: '1px solid var(--hair-2)' }}>
        <div><dt>Planck address</dt><dd className="hex">{k.address && <Copy text={k.address} label="Planck address" />}</dd></div>
        <div><dt>Public key</dt><dd className="hex">{k.slhPk && <Copy text={k.slhPk} show={`${k.slhPk.slice(0, 20)}…${k.slhPk.slice(-8)}`} label="SLH-DSA public key" />}</dd></div>
      </dl>
      <div className="row" style={{ marginTop: 20 }}><button type="button" className="btn" onClick={k.lock}>Lock</button><Forget /></div>
    </div>
  );
}

function Forget() {
  const k = usePlanckKey(), [open, setOpen] = useState(false), [t, setT] = useState(''), a = useAction();
  if (!open) return <button type="button" className="link" onClick={() => setOpen(true)}>Forget this key</button>;
  return (
    <div className="notice" style={{ flexBasis: '100%' }}>
      <p>This deletes the encrypted key from this browser. Without your 24 words, everything in its vaults is lost.</p>
      <div className="field"><label htmlFor="forget">Type FORGET to confirm</label><input id="forget" value={t} onChange={(e) => setT(e.target.value)} autoComplete="off" /></div>
      {a.error && <p className="err" role="alert">{a.error}</p>}
      <div className="row"><button type="button" className="btn btn--small" disabled={t !== 'FORGET' || a.busy} onClick={() => void a.run(k.forget)}>Forget it</button><button type="button" className="link" onClick={() => { setOpen(false); setT(''); }}>Keep it</button></div>
    </div>
  );
}
