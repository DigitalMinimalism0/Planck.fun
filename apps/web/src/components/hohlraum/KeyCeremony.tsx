'use client';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { usePlanckKey } from '@/lib/client/planck-key';
import { Copy, Measuring, useAction } from '@/components/ui/bits';
import { KeyIntro } from './KeyIntro';

const MIN = 10;

/** Create, import, unlock. Used on /hohlraum and on the launch page. Shows nothing once the key is unlocked. */
export function KeyCeremony() {
  const k = usePlanckKey();
  const [mode, setMode] = useState<'choose' | 'create' | 'import'>('choose');
  // Leave the form as soon as a key exists, so old words can never reappear.
  useEffect(() => { if (k.status === 'unlocked') setMode('choose'); }, [k.status]);
  if (k.status === 'loading') return <KeyIntro />;
  if (k.status === 'locked') return <Unlock />;
  if (k.status === 'unlocked') return null;
  if (mode === 'create') return <Create onCancel={() => setMode('choose')} />;
  if (mode === 'import') return <Import onCancel={() => setMode('choose')} />;
  return <KeyIntro onCreate={() => setMode('create')} onImport={() => setMode('import')} />;
}

const rand = (n: number) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
interface Question { at: number; options: string[] }
/** Three positions, each with the right word and three others from the same list. */
function questions(words: string[]): Question[] {
  const spots = words.map((_, i) => i);
  return Array.from({ length: 3 }, () => spots.splice(rand(spots.length), 1)[0]).sort((a, b) => a - b).map((at) => {
    const pool = [...new Set(words)].filter((w) => w !== words[at]), o = Array.from({ length: 3 }, () => pool.splice(rand(pool.length), 1)[0]);
    o.splice(rand(4), 0, words[at]);
    return { at, options: o };
  });
}

function Create({ onCancel }: { onCancel: () => void }) {
  const k = usePlanckKey(), a = useAction();
  const [phrase, setPhrase] = useState<string | null>(null), [saved, setSaved] = useState(false), [stage, setStage] = useState<'words' | 'check' | 'password'>('words'), [err, setErr] = useState<string | null>(null);
  const [answers, setAnswers] = useState<(string | null)[]>([null, null, null]), [p1, setP1] = useState(''), [p2, setP2] = useState(''), [tried, setTried] = useState(false);
  const words = useMemo(() => phrase?.split(' ') ?? [], [phrase]);
  const asked = useMemo(() => (words.length ? questions(words) : []), [words]);
  const reveal = () => { try { setPhrase(k.create().phrase); setErr(null); } catch (e) { setErr(e instanceof Error ? e.message : 'Try again.'); } };

  if (!phrase) return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="note note--warn"><p><b>Next you will see 24 words. They are your key.</b></p><p>Anyone who has them can open your vault. If you lose them and forget your password, nobody can help you. There is no reset.</p></div>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="row"><button type="button" className="btn btn--go" onClick={reveal}>Show my 24 words</button><button type="button" className="link" onClick={onCancel}>Not now</button></div>
    </div>
  );

  if (stage === 'words') return (
    <div className="stack" style={{ gap: 14 }}>
      <p style={{ margin: 0 }}><b style={{ fontWeight: 650 }}>1 of 3. Save these words, in this order.</b> Paper is safest. They will not be shown again later.</p>
      <ol className="phrase" aria-label="Your 24 words">{words.map((w, i) => <li key={i}>{w}</li>)}</ol>
      <div className="small"><Copy text={phrase} show="Copy all words" label="all 24 words" /> <span className="dim">Paste them only into something private, such as a password manager.</span></div>
      <label className="check"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /><b>I have saved all 24 words</b></label>
      <div className="row"><button type="button" className="btn btn--go" disabled={!saved} onClick={() => setStage('check')}>Continue</button><button type="button" className="link" onClick={onCancel}>Cancel</button></div>
    </div>
  );

  const right = asked.every((q, i) => answers[i] === words[q.at]);
  if (stage === 'check') return (
    <div className="stack" style={{ gap: 14 }}>
      <p style={{ margin: 0 }}><b style={{ fontWeight: 650 }}>2 of 3. Quick check.</b> Look at your words and pick the right ones.</p>
      <div className="pick">
        {asked.map((q, i) => (
          <fieldset key={q.at}><legend>Word {q.at + 1}</legend><div>
            {q.options.map((o) => <button key={o} type="button" aria-pressed={answers[i] === o} data-wrong={answers[i] === o && o !== words[q.at] ? '' : undefined} onClick={() => setAnswers((s) => s.map((v, j) => (j === i ? o : v)))}>{o}</button>)}
          </div>{answers[i] && answers[i] !== words[q.at] && <p className="err" role="alert" style={{ marginTop: 6 }}>That is not word {q.at + 1}. Check your list.</p>}</fieldset>
        ))}
      </div>
      <div className="row"><button type="button" className="btn btn--go" disabled={!right} onClick={() => setStage('password')}>Continue</button><button type="button" className="link" onClick={() => { setSaved(false); setAnswers([null, null, null]); setStage('words'); }}>Show the words again</button></div>
    </div>
  );

  const submit = (e: FormEvent) => { e.preventDefault(); setTried(true); if (!right || p1.length < MIN || p1 !== p2) return; void a.run(async () => { await k.confirm(phrase, p1); setPhrase(null); }); };
  return (
    <form onSubmit={submit} noValidate className="stack" style={{ gap: 14 }}>
      <p style={{ margin: 0 }}><b style={{ fontWeight: 650 }}>3 of 3. Choose a password.</b> You type it when you want to use the key in this browser.</p>
      <PasswordPair p1={p1} p2={p2} setP1={setP1} setP2={setP2} tried={tried} />
      {a.error && <p className="err" role="alert">{a.error}</p>}
      <div className="row"><button className="btn btn--go" disabled={a.busy}>{a.busy ? 'Saving…' : 'Save my key'}</button></div>
    </form>
  );
}

function PasswordPair({ p1, p2, setP1, setP2, tried }: { p1: string; p2: string; setP1: (s: string) => void; setP2: (s: string) => void; tried: boolean }) {
  return (
    <>
      <div className="two">
        <div className="field"><label htmlFor="pw1">Password <small>at least {MIN} characters</small></label><input id="pw1" type="password" autoComplete="new-password" value={p1} aria-invalid={tried && p1.length < MIN} onChange={(e) => setP1(e.target.value)} />{tried && p1.length < MIN && <p className="err">Use at least {MIN} characters.</p>}</div>
        <div className="field"><label htmlFor="pw2">Same password again</label><input id="pw2" type="password" autoComplete="new-password" value={p2} aria-invalid={tried && p1 !== p2} onChange={(e) => setP2(e.target.value)} />{tried && p1 !== p2 && <p className="err">The two passwords are different.</p>}</div>
      </div>
      <p className="hint">Forgot it later? Your 24 words bring the key back.</p>
    </>
  );
}

function Import({ onCancel }: { onCancel: () => void }) {
  const k = usePlanckKey(), a = useAction();
  const [phrase, setPhrase] = useState(''), [p1, setP1] = useState(''), [p2, setP2] = useState(''), [tried, setTried] = useState(false);
  const n = phrase.trim() ? phrase.trim().split(/\s+/).length : 0;
  const submit = (e: FormEvent) => { e.preventDefault(); setTried(true); if (n !== 24 || p1.length < MIN || p1 !== p2) return; void a.run(async () => { await k.importPhrase(phrase, p1); setPhrase(''); }); };
  return (
    <form onSubmit={submit} noValidate className="stack" style={{ gap: 14 }}>
      <div className="field"><label htmlFor="phrase">Your 24 words <small className="num">{n} / 24</small></label>
        <textarea id="phrase" rows={3} value={phrase} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => setPhrase(e.target.value)} />
        {tried && n !== 24 && <p className="err">There should be 24 words.</p>}
      </div>
      <p className="note note--warn">Use this key in one browser only. If it is open in another one, close it there first. Two browsers signing for the same vault can put your money at risk.</p>
      <PasswordPair p1={p1} p2={p2} setP1={setP1} setP2={setP2} tried={tried} />
      {a.error && <p className="err" role="alert">{a.error}</p>}
      <div className="row"><button className="btn btn--go" disabled={a.busy}>{a.busy ? 'Importing…' : 'Import my key'}</button><button type="button" className="link" onClick={onCancel}>Not now</button></div>
    </form>
  );
}

function Unlock() {
  const k = usePlanckKey(), a = useAction(), [pw, setPw] = useState('');
  return (
    <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); if (pw) void a.run(async () => { await k.unlock(pw); setPw(''); }); }}>
      <div className="field"><label htmlFor="unlock">Password of your vault key</label>
        <div className="row"><input id="unlock" type="password" autoComplete="current-password" style={{ flex: '1 1 200px', width: 'auto' }} value={pw} onChange={(e) => setPw(e.target.value)} /><button className="btn btn--go" style={{ minHeight: 44 }} disabled={a.busy || !pw}>{a.busy ? 'Unlocking…' : 'Unlock'}</button></div>
      </div>
      {a.busy && <Measuring>This takes a few seconds on purpose.</Measuring>}
      {a.error && <p className="err" role="alert">{a.error}</p>}
      <div className="small"><Forget>Forgot your password?</Forget></div>
    </form>
  );
}

/** The key that is unlocked now, with its controls. */
export function KeyCard() {
  const k = usePlanckKey();
  return (
    <div className="stack" style={{ gap: 12 }}>
      <dl className="dl">
        <div><dt>Quantum address</dt><dd className="hex">{k.address && <Copy text={k.address} show={`${k.address.slice(0, 8)}…${k.address.slice(-6)}`} label="quantum address" />}</dd></div>
        <div><dt>Public key</dt><dd className="hex">{k.slhPk && <Copy text={k.slhPk} show={`${k.slhPk.slice(0, 8)}…${k.slhPk.slice(-6)}`} label="public key" />}</dd></div>
      </dl>
      <p className="dim small" style={{ margin: 0 }}>This key opens your vault. If it is linked to your wallet, it signs your coins too. Lock it when you are done. Your password unlocks it again.</p>
      <div className="row"><button type="button" className="btn btn--small" onClick={k.lock}>Lock</button><Forget>Remove from this browser</Forget></div>
    </div>
  );
}

function Forget({ children }: { children: string }) {
  const k = usePlanckKey(), [open, setOpen] = useState(false), [t, setT] = useState(''), a = useAction();
  if (!open) return <button type="button" className="link" onClick={() => setOpen(true)}>{children}</button>;
  return (
    <div className="note note--bad stack" style={{ flexBasis: '100%', gap: 10 }}>
      <p><b>This deletes your key from this browser.</b> Do it only if you have your 24 words.</p><p>To get the key back, or to set a new password, import the words again. Without them, everything in your vaults is lost for good.</p>
      <div className="field"><label htmlFor="forget">Type REMOVE to confirm</label><input id="forget" value={t} onChange={(e) => setT(e.target.value)} autoComplete="off" /></div>
      {a.error && <p className="err" role="alert">{a.error}</p>}
      <div className="row"><button type="button" className="btn btn--small" disabled={t !== 'REMOVE' || a.busy} onClick={() => void a.run(k.forget)}>Remove the key</button><button type="button" className="link" onClick={() => { setOpen(false); setT(''); }}>Keep it</button></div>
    </div>
  );
}
