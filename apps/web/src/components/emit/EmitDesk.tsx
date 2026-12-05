'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useEmit } from '@/lib/client/emit';
import { useEmitEvm } from '@/lib/client/emit-evm';
import { SOL_PAIR } from '@/lib/client/pairs';
import { usePlanckKey } from '@/lib/client/planck-key';
import { usePresign, useTrialSign, type PresignState, type TrialState } from '@/lib/client/presign';
import { CHAINS, isChain, isEvmChain, padCoinUrl, type ChainId } from '@/lib/chains';
import { publicConfig } from '@/lib/config';
import type { EmitForm, EmitStage, QuotePair } from '@/lib/types';
import { IconCheck, IconSpark, IconUpload } from '@/components/icons';
import { Print } from '@/components/ui/Art';
import { Copy, Failed } from '@/components/ui/bits';
import { explorerTx, units } from '@/components/ui/format';
import { useWallets } from '@/components/site/Account';
import { WalletDialog } from '@/components/site/WalletDialog';
import { KeyCeremony } from '@/components/hohlraum/KeyCeremony';
import { ChainPicker } from './ChainPicker';
import { PairPicker } from './PairPicker';
import { Preview, usePreview } from './Preview';

const bytes = (s: string) => new TextEncoder().encode(s).length;
const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MAX = 4 * 1024 * 1024;
const EMPTY: EmitForm = { chain: 'solana', taxBps: 0, name: '', symbol: '', description: '', twitter: '', image: null, firstBuy: '', seal: false, quoteMint: SOL_PAIR.mint };

const QUICK: Record<ChainId, string[]> = { solana: ['0.1', '0.5', '1', '3'], bsc: ['0.02', '0.1', '0.5', '1'], robinhood: ['0.01', '0.05', '0.1', '0.5'] };
const TAXES: [number, string][] = [[0, 'None'], [100, '1%'], [300, '3%'], [500, '5%']];

export default function EmitDesk({ fee }: { fee: number }) {
  const all = useWallets(), k = usePlanckKey();
  const [f, setF] = useState<EmitForm>(EMPTY), [pair, setPair] = useState<QuotePair>(SOL_PAIR);
  const chain = f.chain, c = CHAINS[chain], evm = isEvmChain(chain) ? chain : null, need = evm ? 'evm' as const : 'solana' as const, me = all[need], canSeal = !evm && !!publicConfig.programId;
  const pre = usePresign({ chain, taxed: f.taxBps > 0, wallet: me, name: f.name, symbol: f.symbol, image: f.image }), sol = useEmit(pre.get), other = useEmitEvm(pre.get), e = evm ? other : sol;
  const trial = useTrialSign(!me, f.name, f.symbol);
  const [tried, setTried] = useState(false), [imgErr, setImgErr] = useState<string | null>(null), [drag, setDrag] = useState(false), [dialog, setDialog] = useState(false);
  const [quote, setQuote] = useState<{ tokens: string | null; error: string | null }>({ tokens: null, error: null });
  const file = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null);
  const up = (p: Partial<EmitForm>) => setF((s) => ({ ...s, ...p }));
  const { digest, url } = usePreview(f.name, f.symbol, f.image);
  useEffect(() => { if (me) setDialog(false); }, [me]);
  // a link may name the chain; otherwise the one that was used last
  useEffect(() => { let x: string | null = null; try { x = new URLSearchParams(window.location.search).get('chain') ?? localStorage.getItem('planck:chain'); } catch { /* private mode */ } if (isChain(x)) setF((s) => ({ ...s, chain: x })); }, []);
  const pickChain = (x: ChainId) => { up({ chain: x, firstBuy: '', seal: false }); try { localStorage.setItem('planck:chain', x); } catch { /* private mode */ } };

  const buy = f.firstBuy.trim(), buyOk = buy === '' || /^(\d+([.,]\d{0,9})?|[.,]\d{1,9})$/.test(buy), buying = buyOk && Number(buy.replace(',', '.')) > 0, locking = f.seal && buying;
  const { quote: askSol } = sol, { quote: askEvm } = other, tax = f.taxBps;
  useEffect(() => {
    setQuote({ tokens: null, error: null });
    if (!buying) return;
    let on = true;
    const t = setTimeout(() => { (evm ? askEvm(evm, buy, tax) : askSol(buy, f.quoteMint)).then((q) => { if (on) setQuote({ tokens: q?.tokens ?? null, error: null }); }).catch((x) => { if (on) setQuote({ tokens: null, error: x instanceof Error ? x.message : null }); }); }, 350);
    return () => { on = false; clearTimeout(t); };
  }, [buy, buying, askSol, askEvm, evm, tax, f.quoteMint]);

  const pick = (x: File | null | undefined) => {
    if (!x) return;
    setImgErr(null);
    if (!TYPES.includes(x.type)) { setImgErr('Use a PNG, JPEG, WebP or GIF.'); return; }
    if (x.size > MAX) { setImgErr(`This file has ${(x.size / 1048576).toFixed(1)} MB. The limit is 4 MB.`); return; }
    up({ image: x });
  };
  // an image may be dropped anywhere on the page, or pasted
  const take = useRef(pick); take.current = pick;
  useEffect(() => {
    const has = (x: DragEvent) => !!x.dataTransfer?.types.includes('Files');
    const over = (x: DragEvent) => { if (has(x)) { x.preventDefault(); setDrag(true); } }, out = (x: DragEvent) => { if (!x.relatedTarget) setDrag(false); };
    const drop = (x: DragEvent) => { if (!has(x)) return; x.preventDefault(); setDrag(false); take.current(x.dataTransfer?.files[0]); };
    const paste = (x: ClipboardEvent) => { const y = [...(x.clipboardData?.files ?? [])].find((z) => z.type.startsWith('image/')); if (y) { x.preventDefault(); take.current(y); } };
    window.addEventListener('dragover', over); window.addEventListener('dragleave', out); window.addEventListener('drop', drop); window.addEventListener('paste', paste);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('dragleave', out); window.removeEventListener('drop', drop); window.removeEventListener('paste', paste); };
  }, []);
  const err = {
    image: !f.image ? 'Add a picture.' : null,
    name: !f.name.trim() ? 'Enter a name.' : bytes(f.name.trim()) > 32 ? 'This name is too long.' : null,
    symbol: !f.symbol.trim() ? 'Enter a ticker.' : bytes(f.symbol.trim()) > 10 ? 'This ticker is too long.' : null,
    twitter: f.twitter.trim() && !/^https:\/\/(x|twitter)\.com\/[A-Za-z0-9_/]+$/i.test(f.twitter.trim()) ? 'Use a full link, such as https://x.com/name.' : null,
    buy: !buyOk ? 'Enter a plain number, such as 0.5.' : null,
    key: locking && k.status !== 'unlocked' ? 'Open your vault key, or switch the lock off.' : null,
  };
  const p = e.progress, show = (m: string | null) => (tried && m ? <p className="err">{m}</p> : null);
  const go = () => {
    if (!me) { setDialog(true); return; }
    setTried(true);
    if (Object.values(err).some(Boolean)) {
      setTimeout(() => { const bad = [...(box.current?.querySelectorAll<HTMLElement>('[aria-invalid="true"]') ?? [])]; bad[0]?.focus(); bad[0]?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 0);
      return;
    }
    void e.emit(f);
  };

  if (p.stage !== 'idle') return <Run chain={chain} progress={p} name={f.name} symbol={f.symbol} url={url} digest={digest} locking={locking} fraction={pre.state.fraction} reset={e.reset} again={() => { setF({ ...EMPTY, chain }); setPair(SOL_PAIR); setTried(false); pre.reset(); e.reset(); }} />;
  return (
    <div className="launch" ref={box}>
      {drag && <div className="dropall" aria-hidden="true">Drop your picture</div>}
      {/* The vault key below has forms of its own. Forms cannot contain each other, so the button names this one. */}
      <form id="launch" className="card launch-f" noValidate onSubmit={(x) => { x.preventDefault(); go(); }}>
        <ChainPicker value={chain} onPick={pickChain} />
        <div className="who">
          <button type="button" className="drop" aria-invalid={tried && !!err.image} onClick={() => file.current?.click()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {url ? <img src={url} alt="Chosen picture" /> : <span><IconUpload size={24} /><b>Add picture</b><small>PNG, JPG, GIF, WebP<br />up to 4 MB</small></span>}
            {url && <em>Change</em>}
          </button>
          <input ref={file} type="file" accept={TYPES.join(',')} className="sr-only" tabIndex={-1} aria-label="Image file" onChange={(x) => { pick(x.target.files?.[0]); x.target.value = ''; }} />
          <div className="stack">
            <div className="field"><label htmlFor="f-name">Name</label><input id="f-name" value={f.name} placeholder="Ultraviolet" autoComplete="off" maxLength={32} aria-invalid={tried && !!err.name} onChange={(x) => up({ name: x.target.value })} />{show(err.name)}</div>
            <div className="field"><label htmlFor="f-sym">Ticker</label><input id="f-sym" value={f.symbol} placeholder="UV" autoComplete="off" autoCapitalize="characters" maxLength={10} aria-invalid={tried && !!err.symbol} onChange={(x) => up({ symbol: x.target.value.toUpperCase().replace(/\s/g, '') })} />{show(err.symbol)}</div>
          </div>
        </div>
        {(imgErr || (tried && err.image)) && <p className="err" role="alert">{imgErr ?? err.image}</p>}

        <details className="more-f"><summary>Description and X link <small>optional</small></summary>
          <div className="stack">
            <div className="field"><label htmlFor="f-desc">Description</label><textarea id="f-desc" rows={3} maxLength={1000} placeholder="What is it about?" value={f.description} onChange={(x) => up({ description: x.target.value })} /></div>
            <div className="field"><label htmlFor="f-x">X link</label><input id="f-x" type="url" placeholder="https://x.com/yourcoin" value={f.twitter} autoComplete="off" aria-invalid={!!f.twitter && !!err.twitter} onChange={(x) => up({ twitter: x.target.value })} />{err.twitter && <p className="err">{err.twitter}</p>}</div>
          </div>
        </details>

        {!evm && <div className="field"><span className="flabel">Pair</span><PairPicker value={pair} onPick={(x) => { setPair(x); up({ quoteMint: x.mint }); }} />
          <p className="hint">{pair.kind === 'sol' ? 'Your coin trades against SOL.' : `Your coin trades against ${pair.symbol}. People can still buy and sell it with SOL here.`}</p>
        </div>}

        <div className="field">
          <label htmlFor="f-buy">Your first buy <small>optional</small></label>
          <div className="amount"><span className="amt"><input id="f-buy" inputMode="decimal" placeholder="0" value={f.firstBuy} autoComplete="off" aria-invalid={!!err.buy} onChange={(x) => up({ firstBuy: x.target.value })} /><b>{c.coin}</b></span>
            <div className="quick">{QUICK[chain].map((v) => <button key={v} type="button" aria-pressed={buy === v} onClick={() => up({ firstBuy: buy === v ? '' : v })}>{v}</button>)}</div>
          </div>
          {err.buy && <p className="err" role="alert">{err.buy}</p>}
          {quote.error && <p className="err" role="alert">{quote.error}</p>}
          {quote.tokens && <p className="hint">About <b className="num">{units(quote.tokens, 6, 0)}</b> {f.symbol || 'tokens'}, {(Number(quote.tokens) / 1e13).toFixed(2)}% of the supply.</p>}
        </div>
        {evm && <div className="field">
          <span className="flabel">Trade tax for you <small>optional</small></span>
          <div className="pairs" role="radiogroup" aria-label="Trade tax">{TAXES.map(([n, t]) => <button key={n} type="button" role="radio" aria-checked={tax === n} style={{ paddingLeft: 13 }} onClick={() => up({ taxBps: n })}>{t}</button>)}</div>
          <p className="hint">{tax === 0 ? (evm === 'bsc' ? 'Without a tax, Flap shares its trading fees with the people who hold the coin.' : 'Without a tax you still earn 70% of the 1% that Pons takes on every trade.') : `Every buy and sale costs ${tax / 100}% more, and it goes to your wallet${evm === 'bsc' ? ', less a share that Flap keeps' : ''}. Many traders avoid coins with a high tax.`}</p>
        </div>}
        {canSeal && buying && (
          <div className="stack" style={{ gap: 12 }}>
            <label className="switch"><span><b>Lock these tokens in my vault</b><small>Everyone can see them there. Only your vault key can take them out.</small></span><input type="checkbox" role="switch" checked={f.seal} onChange={(x) => up({ seal: x.target.checked })} /></label>
            {locking && !publicConfig.audited && <p className="note note--warn">The vault program has not been audited. Lock only what you can afford to lose.</p>}
          </div>
        )}
      </form>

      {locking && k.status !== 'unlocked' && <div className="card launch-k" aria-invalid={tried && !!err.key} tabIndex={-1}><h2>Your vault key</h2><KeyCeremony /></div>}

      <aside className="launch-a" aria-label="Preview and launch">
        <Preview name={f.name} symbol={f.symbol} url={url} digest={digest} locked={locking} pair={evm || pair.kind === 'sol' ? null : pair} chain={chain} />
        <div className="card">
          <SignLine s={pre.state} connected={!!me} trial={trial} />
          <dl className="dl">
            <div><dt>First buy</dt><dd className="num">{buying ? `${buy} ${c.coin}` : 'None'}</dd></div>
            <div><dt>Platform fee</dt><dd className="num">{fee > 0 && !evm ? `${fee} SOL` : 'Free'}</dd></div>
            {chain === 'robinhood' && <div><dt>Pons launch fee</dt><dd className="num">0.0005 ETH</dd></div>}
            <div><dt>{evm ? 'You earn' : 'Creator fees'}</dt><dd>{!evm ? '100% yours' : evm === 'bsc' ? (tax ? `${tax / 100}% trade tax` : 'No trade tax') : `0.7%${tax ? ` + ${tax / 100}%` : ''} of trades`}</dd></div>
          </dl>
          <button form="launch" className="btn btn--go btn--big btn--wide"><i><IconSpark size={17} /></i>{!me ? (all.connecting ? 'Connecting…' : 'Connect wallet') : `Launch ${f.symbol || 'coin'}`}</button>
          {all.error && !me && <p className="err" role="alert">{all.error}</p>}
          <p className="hint">{me ? `You approve once. ${c.name} adds a small network fee.` : 'No account, no email. A wallet is all you need.'}</p>
        </div>
      </aside>
      <WalletDialog open={dialog && !me} onClose={() => setDialog(false)} need={need} />
    </div>
  );
}

/** What the browser does in the background while the form is filled in. */
function SignLine({ s, connected, trial }: { s: PresignState; connected: boolean; trial: TrialState }) {
  if (!connected) return <TrialLine t={trial} />;
  const pct = Math.round(s.fraction * 100);
  const [title, text] = s.stage === 'ready' ? ['Quantum signature ready', 'Made in your browser.']
    : s.stage === 'signing' ? [`Signing your coin, ${pct}%`, 'Keep typing. This runs by itself.']
      : s.stage === 'uploading' ? ['Uploading the picture', 'Keep typing. This runs by itself.']
        : s.stage === 'failed' ? ['Signing stopped', `${s.error} It runs again when you launch.`]
          : ['Quantum signature', 'Starts when picture, name and ticker are there.'];
  return (
    <div className="signline" data-s={s.stage} role="status">
      <span className="signbar" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} className={s.stage === 'ready' || (s.stage === 'signing' && i < s.fraction * 16) ? 'on' : undefined} />)}</span>
      <p><b>{s.stage === 'ready' && <IconCheck size={14} />}{title}</b><small>{text}</small></p>
    </div>
  );
}

/** Without a wallet the browser signs a trial, to show what happens to a coin on its way out. */
function TrialLine({ t }: { t: TrialState }) {
  const [title, text] = t.stage === 'ready' ? ['Your browser can sign', `It just made a trial signature in ${t.seconds < 10 ? t.seconds.toFixed(1) : Math.round(t.seconds)} s: ${t.bytes.toLocaleString('en-US')} bytes, quantum-safe. The real one is made once your wallet is connected.`]
    : t.stage === 'signing' ? [`Signing a trial, ${Math.round(t.fraction * 100)}%`, 'Your browser does this by itself. Nothing is sent.']
      : ['Quantum signature', 'Type a name and a ticker, and watch your browser sign. Free, and no key to save.'];
  return (
    <div className="signline" data-s={t.stage} role="status">
      <span className="signbar" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} className={t.stage === 'ready' || (t.stage === 'signing' && i < t.fraction * 16) ? 'on' : undefined} />)}</span>
      <p><b>{t.stage === 'ready' && <IconCheck size={14} />}{title}</b><small>{text}</small></p>
    </div>
  );
}

const PHASES: [string, EmitStage[]][] = [
  ['Sign and prepare', ['signing', 'pinning', 'building']],
  ['Approve in your wallet', ['wallet']],
  ['Create the coin', ['swapping', 'sending', 'sealing']],
  ['Add it to the board', ['confirming']],
];

function Run({ chain, progress: p, name, symbol, url, digest, locking, fraction, reset, again }: { chain: ChainId; progress: ReturnType<typeof useEmit>['progress']; name: string; symbol: string; url: string; digest: string; locking: boolean; fraction: number; reset: () => void; again: () => void }) {
  const box = useRef<HTMLElement>(null), reached = useRef(0);
  const i = PHASES.findIndex(([, l]) => l.includes(p.stage));
  if (i >= 0) reached.current = i;
  const done = p.stage === 'done', failed = p.stage === 'failed';
  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, []);
  const link = p.mint ? `${publicConfig.siteUrl}/coin/${p.mint}` : '';
  const tweet = `https://x.com/intent/post?text=${encodeURIComponent(`${name} ($${symbol}) is live on ${CHAINS[chain].pad}, signed for the quantum age.`)}&url=${encodeURIComponent(link)}`;
  return (
    <section ref={box} className="run" data-done={done || undefined} aria-label="Launch">
      <div className="run-art">{done ? <Print n="hero-s" w={390} h={558} eager /> : <Print n="press" w={360} h={240} eager />}</div>
      <div className="run-b">
        <div aria-live="polite">{failed ? <Failed title="The launch stopped." detail={p.error ?? p.message} retry={reset} retryLabel="Back to the form" /> : <h2>{done ? `${name} is live` : p.message}</h2>}</div>
        {done ? <p className="dim">{p.message}</p> : !failed && <p className="dim">{p.stage === 'signing' && fraction < 1 ? `${Math.round(fraction * 100)}%. Your browser is making the signature.` : 'Keep this page open.'}</p>}
        {!done && <ol className="stages">{PHASES.map(([t], j) => { const st = j < reached.current ? 'done' : j === reached.current && !failed ? 'on' : 'wait'; return <li key={t} data-s={st}><span>{t}{j === 2 && locking ? ' and lock your tokens' : ''}</span><span>{st === 'done' ? 'done' : j === reached.current ? (failed ? 'stopped' : 'now') : ''}</span></li>; })}</ol>}
        {done && p.mint && (
          <>
            <Preview name={name} symbol={symbol} url={url} digest={digest} locked={locking} pair={null} chain={chain} />
            <div className="row"><Link className="btn btn--go btn--big" href={`/coin/${p.mint}`}>Open {symbol}</Link><a className="btn btn--big" href={tweet} target="_blank" rel="noreferrer">Post on X</a></div>
            <p className="small row"><Copy text={p.mint} show="Copy address" label="coin address" /><a className="a" href={padCoinUrl(p.mint, chain)} target="_blank" rel="noreferrer">{CHAINS[chain].pad}</a>{p.signature && <a className="a" href={explorerTx(p.signature, chain)} target="_blank" rel="noreferrer">Transaction</a>}<button type="button" className="link" onClick={again}>Launch another</button></p>
          </>
        )}
        {failed && p.signature && p.mint && <p className="dim">The coin was already sent before this stopped. <Link className="a" href={`/coin/${p.mint}`}>Look at it</Link> before you try again.</p>}
      </div>
    </section>
  );
}
