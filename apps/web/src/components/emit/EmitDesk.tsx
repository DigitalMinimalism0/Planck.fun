'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { spectralLines } from '@planck/crypto';
import { useEmit } from '@/lib/client/emit';
import { usePlanckKey } from '@/lib/client/planck-key';
import { useRegistration } from '@/lib/client/registration';
import { useWalletSummary } from '@/lib/client/wallet';
import { publicConfig } from '@/lib/config';
import type { EmitForm, EmitStage } from '@/lib/types';
import { Failed } from '@/components/ui/bits';
import { explorerTx, units } from '@/components/ui/format';
import { WalletDialog } from '@/components/site/WalletDialog';
import { Conflict } from '@/components/hohlraum/Desk';
import { KeyCeremony } from '@/components/hohlraum/KeyCeremony';
import { Halftone } from '@/viz/Halftone';
import { SpectralSignature } from '@/viz/SpectralSignature';
import { Hypertree } from '@/viz/Trees';

const bytes = (s: string) => new TextEncoder().encode(s).length;
const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MAX = 5 * 1024 * 1024;
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');

/** The order in which the data layer works. 'registering' may come round again after the wallet, for a first coin. */
const STAGES: [EmitStage, string][] = [
  ['uploading', 'Image to IPFS'], ['registering', 'Key registration'], ['signing', 'Post-quantum signature'], ['pinning', 'Proof to IPFS'], ['building', 'Transaction'],
  ['wallet', 'Your approval'], ['sending', 'Emission'], ['sealing', 'Sealing'], ['confirming', 'Confirmation'],
];

export default function EmitDesk({ fee }: { fee: number }) {
  const e = useEmit(), k = usePlanckKey(), w = useWalletSummary(), r = useRegistration();
  const canSeal = !!publicConfig.programId;
  const [f, setF] = useState<EmitForm>({ name: '', symbol: '', description: '', twitter: '', image: null, devBuySol: '', seal: canSeal });
  const [tried, setTried] = useState(false), [dialog, setDialog] = useState(false), [imgErr, setImgErr] = useState<string | null>(null), [over, setOver] = useState(false);
  const [quote, setQuote] = useState<string | null>(null), [digest, setDigest] = useState('0'.repeat(64)), [imgHash, setImgHash] = useState(''), [url, setUrl] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const up = (p: Partial<EmitForm>) => setF((s) => ({ ...s, ...p }));

  // preview digest: not the real one (that needs the mint), but it moves with every input in the same way
  useEffect(() => {
    let on = true;
    void crypto.subtle.digest('SHA-256', new TextEncoder().encode(`planck.fun/preview\n${f.name}\n${f.symbol}\n${imgHash}`)).then((d) => { if (on) setDigest(hex(d)); });
    return () => { on = false; };
  }, [f.name, f.symbol, imgHash]);
  const lines = useMemo(() => spectralLines(digest), [digest]);
  useEffect(() => {
    if (!f.image) { setUrl(''); setImgHash(''); return; }
    const u = URL.createObjectURL(f.image); let on = true; setUrl(u);
    void f.image.arrayBuffer().then((b) => crypto.subtle.digest('SHA-256', b)).then((d) => { if (on) setImgHash(hex(d)); });
    return () => { on = false; URL.revokeObjectURL(u); };
  }, [f.image]);
  const buy = f.devBuySol.trim(), buyOk = buy === '' || /^(\d+([.,]\d{0,9})?|[.,]\d{1,9})$/.test(buy), buying = buyOk && Number(buy.replace(',', '.')) > 0;
  const { quote: ask } = e;
  useEffect(() => {
    setQuote(null); if (!buying) return; let on = true;
    const t = setTimeout(() => { ask(buy).then((q) => { if (on) setQuote(q?.tokens ?? null); }).catch(() => {}); }, 350);
    return () => { on = false; clearTimeout(t); };
  }, [buy, buying, ask]);

  const pick = (x: File | null | undefined) => {
    if (!x) return; setImgErr(null);
    if (!TYPES.includes(x.type)) { setImgErr('Use a PNG, JPEG, WebP or GIF.'); return; }
    if (x.size > MAX) { setImgErr(`This file has ${(x.size / 1048576).toFixed(1)} MB. The limit is 5 MB.`); return; }
    up({ image: x });
  };
  const err = {
    name: !f.name.trim() ? 'A coin needs a name.' : bytes(f.name.trim()) > 32 ? 'The name is longer than 32 bytes.' : null,
    symbol: !f.symbol.trim() ? 'A coin needs a ticker.' : bytes(f.symbol.trim()) > 10 ? 'The ticker is longer than 10 bytes.' : null,
    image: !f.image ? 'A coin needs an image.' : null,
    twitter: f.twitter.trim() && !/^https:\/\/(www\.)?(x|twitter)\.com\/[\w/?=&.-]+$/i.test(f.twitter.trim()) ? 'Use a full link, such as https://x.com/name.' : null,
    buy: !buyOk ? 'Enter a plain number of SOL.' : null,
  };
  const valid = Object.values(err).every((x) => !x), keyed = k.status === 'unlocked', p = e.progress, busy = p.stage !== 'idle' && p.stage !== 'done' && p.stage !== 'failed';
  const submit = (ev: FormEvent) => { ev.preventDefault(); setTried(true); if (!valid) { document.querySelector<HTMLElement>('.emit [aria-invalid="true"]')?.focus(); return; } if (!w.address) { setDialog(true); return; } if (keyed && !r.conflict) void e.emit(f); };
  const show = (m: string | null) => (tried && m ? <p className="err">{m}</p> : null);
  const sealing = f.seal && buying;

  return (
    <>
      {p.stage !== 'idle' && <Climb progress={p} seed={digest} sealing={sealing} name={f.name} reset={e.reset} />}
      <div className="emit" hidden={busy || p.stage === 'done'}>
        <div>
          {!keyed && (
            <section className="notice" aria-label="Planck key" style={{ marginBottom: 34, borderColor: 'var(--ink)' }}>
              <h2 className="h-sec">{k.status === 'locked' ? 'Unlock your constant' : 'First, a constant'}</h2>
              <KeyCeremony compact />
            </section>
          )}
          {r.conflict && <div style={{ marginBottom: 34 }}><Conflict /></div>}
          <form className="slip" onSubmit={submit} noValidate>
            <button type="button" className={over ? 'drop is-over' : 'drop'} aria-invalid={tried && !!err.image} onClick={() => file.current?.click()}
              onDragOver={(ev) => { ev.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(ev) => { ev.preventDefault(); setOver(false); pick(ev.dataTransfer.files[0]); }}>
              <span className="sq" style={url ? { background: 'none' } : undefined}>{url && <Halftone src={url} digest={digest} n={40} label="Chosen image" />}</span>
              <span><b>{f.image ? 'Change the image' : 'Choose an image'}</b><span className="dim it">PNG, JPEG, WebP or GIF, up to 5 MB</span>{imgErr && <span className="err" style={{ display: 'block' }} role="alert">{imgErr}</span>}{show(imgErr ? null : err.image)}</span>
            </button>
            <input ref={file} type="file" accept={TYPES.join(',')} className="sr-only" tabIndex={-1} aria-label="Image file" onChange={(ev) => { pick(ev.target.files?.[0]); ev.target.value = ''; }} />
            <div className="field"><label htmlFor="f-name">Name <span className="count">{bytes(f.name)}/32</span></label><input id="f-name" value={f.name} autoComplete="off" aria-invalid={tried && !!err.name} onChange={(ev) => up({ name: ev.target.value })} />{show(err.name)}</div>
            <div className="field"><label htmlFor="f-sym">Ticker <span className="count">{bytes(f.symbol)}/10</span></label><input id="f-sym" value={f.symbol} autoComplete="off" autoCapitalize="characters" aria-invalid={tried && !!err.symbol} onChange={(ev) => up({ symbol: ev.target.value.toUpperCase().replace(/\s/g, '') })} />{show(err.symbol)}</div>
            <div className="field"><label htmlFor="f-desc">Description <span className="it">optional</span></label><textarea id="f-desc" rows={2} maxLength={1000} value={f.description} onChange={(ev) => up({ description: ev.target.value })} /></div>
            <div className="field"><label htmlFor="f-x">X link <span className="it">optional</span></label><input id="f-x" className="is-mono" type="url" placeholder="https://x.com/" value={f.twitter} autoComplete="off" aria-invalid={tried && !!err.twitter} onChange={(ev) => up({ twitter: ev.target.value })} />{show(err.twitter)}</div>
            <div className="field"><label htmlFor="f-buy">Dev buy, in SOL <span className="it">optional</span></label><input id="f-buy" inputMode="decimal" placeholder="0.0" value={f.devBuySol} autoComplete="off" aria-invalid={tried && !!err.buy} onChange={(ev) => up({ devBuySol: ev.target.value })} />{show(err.buy)}{quote && <p className="hint">About <span className="num">{units(quote, 6, 0)}</span> {f.symbol || 'tokens'}</p>}</div>
            {canSeal && <label className="toggle"><span><b>Seal the dev buy in the Hohlraum</b><span className="hint" style={{ display: 'block' }}>The tokens you buy go straight to your vault. Your wallet alone cannot sell them.</span></span><input type="checkbox" role="switch" checked={f.seal} onChange={(ev) => up({ seal: ev.target.checked })} /></label>}

            <ol className="before" aria-label="What will happen">
              <li>Your image is pinned to IPFS.</li>
              <li>Your Planck key signs the name, the ticker, the image and the mint. This takes a little while.</li>
              {r.status !== 'registered' && <li>Your key is registered to this wallet, once.</li>}
              <li>Your wallet opens. You approve the new coin{buying ? `, a buy of ${buy} SOL` : ''}{sealing ? ', and its transfer to your vault' : ''}.</li>
              <li>{fee > 0 ? <>The platform fee is {fee} SOL. Solana and pump.fun charge their own.</> : <>There is no platform fee. Solana and pump.fun charge their own.</>}</li>
            </ol>
            <button className="btn btn--solid btn--wide" style={{ fontSize: 23, padding: '15px 20px 16px' }} disabled={busy || !keyed || r.conflict}>{!keyed ? 'A Planck key comes first' : !w.address ? 'Connect Wallet' : 'Sign and emit'}</button>
          </form>
        </div>
        <aside aria-label="Preview">
          <div className="specimen">
            <div className="pic"><Halftone src={url} digest={digest} n={84} label={f.image ? 'Preview of the image in halftone' : 'A plate drawn from the text you have typed'} /></div>
            <div className="strip"><SpectralSignature digest={digest} lines={lines} label="Preview of the spectral signature" /></div>
            <h2>{f.name || <span className="dim it">Untitled</span>}</h2>
            <span className="mono dim">{f.symbol || 'TICKER'}</span>
          </div>
          <p className="figcap" style={{ padding: '4px 6px' }}><b>Fig. 2 —</b>A preview. The final lines also depend on the mint, which is drawn at the last moment.</p>
        </aside>
      </div>
      <WalletDialog open={dialog && !w.address} onClose={() => setDialog(false)} />
    </>
  );
}

function Climb({ progress: p, seed, sealing, name, reset }: { progress: ReturnType<typeof useEmit>['progress']; seed: string; sealing: boolean; name: string; reset: () => void }) {
  const list = sealing ? STAGES : STAGES.filter(([s]) => s !== 'sealing');
  const reached = useRef(-1), frac = useRef(0), box = useRef<HTMLElement>(null);
  const i = list.findIndex(([s]) => s === p.stage);
  if (i >= 0 && p.stage === 'uploading') { reached.current = 0; frac.current = 0; }
  if (i > reached.current) reached.current = i;
  const sign = list.findIndex(([s]) => s === 'signing');
  if (p.stage === 'signing') frac.current = p.fraction ?? 0; else if (reached.current > sign) frac.current = 1;
  const done = p.stage === 'done', failed = p.stage === 'failed';
  useEffect(() => { box.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, []);
  return (
    <section ref={box} className="dark climb" aria-label="Emission">
      <div><Hypertree fraction={frac.current} seed={seed} /><p className="figcap"><b>Fig. 3 —</b>SLH-DSA: fourteen small trees at the foot, then seven layers, each signing the one below.</p></div>
      <div>
        <div aria-live="polite">
          {failed ? <Failed detail={p.error ?? p.message} retry={reset} retryLabel="Return to the form" /> : <h2>{done ? <span className="it">{p.message || 'Observed.'}</span> : p.message || 'Measuring…'}</h2>}
        </div>
        <ol className="stages">{list.map(([s, t], j) => {
          const st = done || j < reached.current ? 'done' : j === reached.current && !failed ? 'on' : 'wait';
          return <li key={s} data-s={st}><span>{t}</span><span>{st === 'done' ? 'done' : j === reached.current ? (failed ? 'stopped' : s === 'signing' && p.fraction != null ? `${Math.round(p.fraction * 100)}%` : 'now') : ''}</span></li>;
        })}</ol>
        {(done || (failed && p.signature)) && p.mint && (
          <div className="row" style={{ marginTop: 26 }}><Link className="btn btn--solid" href={`/coin/${p.mint}`}>See {name || 'the coin'}</Link>{p.signature && <a href={explorerTx(p.signature)} target="_blank" rel="noreferrer">Transaction</a>}{done && <button type="button" className="link" onClick={reset}>Emit another</button>}</div>
        )}
        {failed && p.signature && <p className="dim" style={{ marginTop: 14 }}>The coin transaction was sent before this stopped. Check it before trying again.</p>}
      </div>
    </section>
  );
}
