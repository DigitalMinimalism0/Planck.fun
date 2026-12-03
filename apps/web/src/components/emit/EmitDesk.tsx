'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useEmit } from '@/lib/client/emit';
import { usePlanckKey } from '@/lib/client/planck-key';
import { useRegistration } from '@/lib/client/registration';
import { useWalletSummary } from '@/lib/client/wallet';
import { publicConfig } from '@/lib/config';
import type { EmitForm, EmitStage } from '@/lib/types';
import { IconCheck, IconUpload } from '@/components/icons';
import { Failed, Measuring } from '@/components/ui/bits';
import { explorerTx, short, units } from '@/components/ui/format';
import { ConnectButton } from '@/components/site/Account';
import { Conflict } from '@/components/hohlraum/Desk';
import { KeyCeremony } from '@/components/hohlraum/KeyCeremony';
import { Hypertree } from '@/viz/Trees';
import { Preview, usePreview } from './Preview';

const bytes = (s: string) => new TextEncoder().encode(s).length;
const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MAX = 4 * 1024 * 1024;
export const STEP_NAMES = ['Your coin', 'First buy', 'Sign and launch'];

/** The order in which the data layer works. 'registering' may come round again after the wallet, for a first coin. */
const STAGES: [EmitStage, string][] = [
  ['uploading', 'Upload the image'], ['registering', 'Link your key to your wallet'], ['signing', 'Quantum signature'], ['pinning', 'Save the proof'], ['building', 'Prepare the transaction'],
  ['wallet', 'You approve in your wallet'], ['sending', 'Create the coin'], ['sealing', 'Lock your tokens'], ['confirming', 'Final check'],
];

export default function EmitDesk({ fee }: { fee: number }) {
  const e = useEmit(), k = usePlanckKey(), w = useWalletSummary(), r = useRegistration();
  const canSeal = !!publicConfig.programId;
  const [f, setF] = useState<EmitForm>({ name: '', symbol: '', description: '', twitter: '', image: null, devBuySol: '', seal: false });
  const [step, setStep] = useState(0), [tried, setTried] = useState(false), [imgErr, setImgErr] = useState<string | null>(null), [over, setOver] = useState(false), [quote, setQuote] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null), [drag, setDrag] = useState(false);
  const up = (p: Partial<EmitForm>) => setF((s) => ({ ...s, ...p }));
  const { digest, url } = usePreview(f.name, f.symbol, f.image);

  const buy = f.devBuySol.trim(), buyOk = buy === '' || /^(\d+([.,]\d{0,9})?|[.,]\d{1,9})$/.test(buy), buying = buyOk && Number(buy.replace(',', '.')) > 0, locking = f.seal && buying;
  const { quote: ask } = e;
  useEffect(() => {
    setQuote(null); if (!buying) return; let on = true;
    const t = setTimeout(() => { ask(buy).then((q) => { if (on) setQuote(q?.tokens ?? null); }).catch(() => {}); }, 350);
    return () => { on = false; clearTimeout(t); };
  }, [buy, buying, ask]);

  const pick = (x: File | null | undefined) => {
    if (!x) return; setImgErr(null);
    if (!TYPES.includes(x.type)) { setImgErr('Use a PNG, JPEG, WebP or GIF.'); return; }
    if (x.size > MAX) { setImgErr(`This file has ${(x.size / 1048576).toFixed(1)} MB. The limit is 4 MB.`); return; }
    up({ image: x });
  };
  // an image may be dropped anywhere on the page, or pasted
  const take = useRef(pick); take.current = pick;
  useEffect(() => {
    if (step !== 0) return;
    const has = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const over2 = (e: DragEvent) => { if (has(e)) { e.preventDefault(); setDrag(true); } }, out = (e: DragEvent) => { if (!e.relatedTarget) setDrag(false); };
    const drop = (e: DragEvent) => { if (!has(e)) return; e.preventDefault(); setDrag(false); setOver(false); take.current(e.dataTransfer?.files[0]); };
    const paste = (e: ClipboardEvent) => { const x = [...(e.clipboardData?.files ?? [])].find((y) => y.type.startsWith('image/')); if (x) { e.preventDefault(); take.current(x); } };
    window.addEventListener('dragover', over2); window.addEventListener('dragleave', out); window.addEventListener('drop', drop); window.addEventListener('paste', paste);
    return () => { setDrag(false); window.removeEventListener('dragover', over2); window.removeEventListener('dragleave', out); window.removeEventListener('drop', drop); window.removeEventListener('paste', paste); };
  }, [step]);
  const err = {
    image: !f.image ? 'Choose an image.' : null,
    name: !f.name.trim() ? 'Enter a name.' : bytes(f.name.trim()) > 32 ? 'This name is too long.' : null,
    symbol: !f.symbol.trim() ? 'Enter a ticker.' : bytes(f.symbol.trim()) > 10 ? 'This ticker is too long.' : null,
    twitter: f.twitter.trim() && !/^https:\/\/(www\.)?(x|twitter)\.com\/[\w/?=&.-]+$/i.test(f.twitter.trim()) ? 'Use a full link, such as https://x.com/name.' : null,
  };
  const coinOk = Object.values(err).every((x) => !x);
  const p = e.progress, busy = p.stage !== 'idle' && p.stage !== 'done' && p.stage !== 'failed';
  const show = (m: string | null) => (tried && m ? <p className="err">{m}</p> : null);
  const to = (n: number) => { setStep(n); setTried(false); box.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  const next = () => {
    setTried(true);
    if (step === 0 && !coinOk) { setTimeout(() => { const bad = [...document.querySelectorAll<HTMLElement>('.launch [aria-invalid="true"]')]; bad[0]?.focus(); bad.forEach((x) => { x.classList.remove('shake'); void x.offsetWidth; x.classList.add('shake'); }); }, 0); return; }
    if (step === 1 && !buyOk) return;
    to(step + 1);
  };
  const walletOk = !!w.address, keyOk = k.status === 'unlocked', ready = walletOk && keyOk && !r.conflict;

  if (p.stage !== 'idle') return <Run progress={p} seed={digest} locking={locking} name={f.name} reset={e.reset} again={() => { setF((s) => ({ ...s, name: '', symbol: '', description: '', image: null, devBuySol: '' })); setStep(0); e.reset(); }} />;
  return (
    <div className="launch" ref={box} style={{ scrollMarginTop: 90 }}>
      {drag && <div className="dropall" aria-hidden="true">Drop your image</div>}
      <ol className="steps" aria-label="Steps">{STEP_NAMES.map((t, i) => <li key={t} aria-current={i === step ? 'step' : undefined} data-done={i < step || undefined}>{i < step ? <button type="button" onClick={() => to(i)}><i><IconCheck size={13} /></i>{t}</button> : <><i>{i + 1}</i>{t}</>}</li>)}</ol>
      <div className="cols" style={{ marginTop: 0 }}>
        <div className="card">
          {step === 0 && (
            <form className="stack stepin" onSubmit={(ev) => { ev.preventDefault(); next(); }} noValidate>
              <button type="button" className={over ? 'drop is-over' : 'drop'} aria-invalid={tried && !!err.image} onClick={() => file.current?.click()}
                onDragOver={() => setOver(true)} onDragLeave={() => setOver(false)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <span className="sq">{url ? <img src={url} alt="Chosen image" /> : <IconUpload size={26} />}</span>
                <span><b style={{ fontWeight: 600 }}>{f.image ? 'Change image' : 'Choose an image'}</b><span className="hint" style={{ display: 'block' }}>Click, drop or paste. PNG, JPEG, WebP or GIF, up to 4 MB.</span>{imgErr && <span className="err" style={{ display: 'block' }} role="alert">{imgErr}</span>}{!imgErr && tried && err.image && <span className="err" style={{ display: 'block' }}>{err.image}</span>}</span>
              </button>
              <input ref={file} type="file" accept={TYPES.join(',')} className="sr-only" tabIndex={-1} aria-label="Image file" onChange={(ev) => { pick(ev.target.files?.[0]); ev.target.value = ''; }} />
              <div className="two">
                <div className="field"><label htmlFor="f-name">Name <small className="num">{bytes(f.name)}/32</small></label><input id="f-name" value={f.name} placeholder="Ultraviolet" autoComplete="off" aria-invalid={tried && !!err.name} onChange={(ev) => up({ name: ev.target.value })} />{show(err.name)}</div>
                <div className="field"><label htmlFor="f-sym">Ticker <small className="num">{bytes(f.symbol)}/10</small></label><input id="f-sym" value={f.symbol} placeholder="UV" autoComplete="off" autoCapitalize="characters" aria-invalid={tried && !!err.symbol} onChange={(ev) => up({ symbol: ev.target.value.toUpperCase().replace(/\s/g, '') })} />{show(err.symbol)}</div>
              </div>
              <div className="field"><label htmlFor="f-desc">Description <small>optional</small></label><textarea id="f-desc" rows={3} maxLength={1000} placeholder="What is it about?" value={f.description} onChange={(ev) => up({ description: ev.target.value })} /></div>
              <div className="field"><label htmlFor="f-x">X link <small>optional</small></label><input id="f-x" type="url" placeholder="https://x.com/yourcoin" value={f.twitter} autoComplete="off" aria-invalid={tried && !!err.twitter} onChange={(ev) => up({ twitter: ev.target.value })} />{show(err.twitter)}</div>
              <button className="btn btn--go btn--big btn--wide">Continue</button>
            </form>
          )}

          {step === 1 && (
            <form className="stack stepin" onSubmit={(ev) => { ev.preventDefault(); next(); }} noValidate>
              <div><h2 style={{ fontSize: 22, margin: 0 }}>Buy some of your own coin?</h2><p className="dim" style={{ margin: '4px 0 0' }}>Optional. You can be the first buyer, in the same moment the coin is created.</p></div>
              <div className="pay">
                <label htmlFor="f-buy"><span>You pay</span></label>
                <div><input id="f-buy" inputMode="decimal" placeholder="0" value={f.devBuySol} autoComplete="off" aria-invalid={tried && !buyOk} onChange={(ev) => up({ devBuySol: ev.target.value })} /><b>SOL</b></div>
                <div className="quick">{['0', '0.1', '0.5', '1'].map((v) => <button key={v} type="button" aria-pressed={v === '0' ? buy === '' : buy === v} onClick={() => up({ devBuySol: v === '0' ? '' : v })}>{v === '0' ? 'No buy' : v}</button>)}</div>
              </div>
              {!buyOk && <p className="err" role="alert">Enter a plain number, such as 0.5.</p>}
              {quote && <p style={{ margin: 0 }}>You get about <b className="num" style={{ fontWeight: 650 }}>{units(quote, 6, 0)} {f.symbol}</b>, {(Number(quote) / 1e13).toFixed(2)}% of the supply.</p>}
              {canSeal && buying && (
                <label className="switch"><span><b>Lock these tokens in my vault</b><small>They go straight into your vault and everyone can see them there. Only your quantum key can take them out.</small></span><input type="checkbox" role="switch" checked={f.seal} onChange={(ev) => up({ seal: ev.target.checked })} /></label>
              )}
              {locking && !publicConfig.audited && <p className="note note--warn">The vault program has not been audited. Lock only what you can afford to lose.</p>}
              <div className="row" style={{ flexWrap: 'nowrap' }}><button type="button" className="btn btn--big" onClick={() => to(0)}>Back</button><button className="btn btn--go btn--big" style={{ flex: 1 }}>{buying ? 'Continue' : 'Continue without a buy'}</button></div>
            </form>
          )}

          {step === 2 && (
            <div className="stack stepin">
              <ol className="todo">
                <Todo no={1} done={walletOk} now={!walletOk} title={walletOk ? `Wallet connected: ${short(w.address!)}` : 'Connect your wallet'} text={walletOk ? undefined : 'It pays the fee and approves the launch.'}><ConnectButton /></Todo>
                <Todo no={2} done={keyOk} now={walletOk && !keyOk} title={keyOk ? 'Quantum key unlocked' : k.status === 'locked' ? 'Unlock your quantum key' : 'Create your quantum key'}>{k.status === 'loading' ? <Measuring /> : <KeyCeremony />}</Todo>
                <Todo no={3} done={false} now={ready} title="Launch">
                  {r.conflict && <Conflict />}
                  <dl className="dl">
                    <div><dt>Coin</dt><dd>{f.name} ({f.symbol})</dd></div>
                    <div><dt>First buy</dt><dd className="num">{buying ? <>{buy} SOL{locking ? ', locked in your vault' : ''}</> : 'none'}</dd></div>
                    <div><dt>Platform fee</dt><dd className="num">{fee > 0 ? `${fee} SOL` : 'free'}</dd></div>
                    {r.status !== 'registered' && <div><dt>First time</dt><dd>Links your key to this wallet</dd></div>}
                  </dl>
                  <p className="hint" style={{ margin: '4px 0 14px' }}>Solana and pump.fun charge their own small fees. The signature takes up to half a minute, then your wallet asks you to approve.</p>
                  <button type="button" className="btn btn--go btn--big btn--wide" disabled={busy || !ready} onClick={() => void e.emit(f)}>{!walletOk ? 'Connect your wallet first' : !keyOk ? (k.status === 'locked' ? 'Unlock your key first' : 'Create your key first') : `Launch ${f.symbol}`}</button>
                </Todo>
              </ol>
              <div><button type="button" className="btn" onClick={() => to(1)}>Back</button></div>
            </div>
          )}
        </div>
        <aside aria-label="Preview"><Preview name={f.name} symbol={f.symbol} url={url} digest={digest} locked={locking} /></aside>
      </div>
    </div>
  );
}

function Todo({ no, done, now, title, text, children }: { no: number; done: boolean; now: boolean; title: string; text?: string; children?: ReactNode }) {
  return <li data-now={now || undefined}><h3>{done ? <IconCheck size={24} /> : <i>{no}</i>}{title}</h3>{!done && text && <p>{text}</p>}{!done && <div>{children}</div>}</li>;
}

function Run({ progress: p, seed, locking, name, reset, again }: { progress: ReturnType<typeof useEmit>['progress']; seed: string; locking: boolean; name: string; reset: () => void; again: () => void }) {
  const list = locking ? STAGES : STAGES.filter(([s]) => s !== 'sealing');
  const reached = useRef(-1), frac = useRef(0), box = useRef<HTMLElement>(null);
  const i = list.findIndex(([s]) => s === p.stage);
  if (i >= 0 && p.stage === 'uploading') { reached.current = 0; frac.current = 0; }
  if (i > reached.current) reached.current = i;
  const sign = list.findIndex(([s]) => s === 'signing');
  if (p.stage === 'signing') frac.current = p.fraction ?? 0; else if (reached.current > sign) frac.current = 1;
  const done = p.stage === 'done', failed = p.stage === 'failed';
  useEffect(() => { box.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, []);
  return (
    <section ref={box} className="card run" data-done={done || undefined} aria-label="Launch" style={{ scrollMarginTop: 90 }}>
      <div className="stack" style={{ gap: 14, alignContent: 'start' }}>
        <div aria-live="polite">
          {failed ? <Failed title="The launch stopped." detail={p.error ?? p.message} retry={reset} retryLabel="Back to the form" /> : <h2 style={{ fontSize: 26, margin: 0 }}>{done ? `${name || 'Your coin'} is live` : p.message || 'Starting…'}</h2>}
        </div>
        {!done && !failed && <p className="dim" style={{ margin: 0 }}>Keep this page open.</p>}
        <ol className="stages">{list.map(([s, t], j) => {
          const st = done || j < reached.current ? 'done' : j === reached.current && !failed ? 'on' : 'wait';
          return <li key={s} data-s={st}><span>{t}</span><span>{st === 'done' ? 'done' : j === reached.current ? (failed ? 'stopped' : s === 'signing' && p.fraction != null ? `${Math.round(p.fraction * 100)}%` : 'now') : ''}</span></li>;
        })}</ol>
        {(done || (failed && p.signature)) && p.mint && (
          <div className="row"><Link className="btn btn--go btn--big" href={`/coin/${p.mint}`}>See {name || 'the coin'}</Link>{p.signature && <a className="a" href={explorerTx(p.signature)} target="_blank" rel="noreferrer">Transaction</a>}{done && <button type="button" className="link" onClick={again}>Launch another</button>}</div>
        )}
        {failed && p.signature && <p className="dim" style={{ margin: 0 }}>The coin was already sent before this stopped. Look at it before you try again.</p>}
      </div>
      <div className="fig"><Hypertree fraction={frac.current} seed={seed} /></div>
    </section>
  );
}
