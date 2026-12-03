'use client';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { usePlanckKey } from '@/lib/client/planck-key';
import { useRegistration } from '@/lib/client/registration';
import { useVault } from '@/lib/client/vault';
import { useWalletSummary } from '@/lib/client/wallet';
import { publicConfig } from '@/lib/config';
import type { VaultAsset, VaultState, WithdrawStage } from '@/lib/types';
import { Copy, Failed, Measuring, useAction } from '@/components/ui/bits';
import { explorerTx, short, units, unitsExact } from '@/components/ui/format';
import { WalletDialog } from '@/components/site/WalletDialog';
import { setCavity } from '@/viz/Cavity';
import { WotsChains } from '@/viz/Trees';
import { KeyCeremony } from './KeyCeremony';

type Vault = ReturnType<typeof useVault>;

/** The whole vault desk. useVault is called once here, because each call keeps its own state. */
export default function Desk() {
  const k = usePlanckKey(), w = useWalletSummary(), v = useVault();
  const unlocked = k.status === 'unlocked';
  const sol = v.current?.assets.find((a) => a.kind === 'sol');
  useEffect(() => {
    const n = sol ? Number(sol.amount) / 1e9 : 0;
    const tokens = v.current?.assets.some((a) => a.kind !== 'sol' && a.amount !== '0') ? 2 : 0;
    setCavity(v.current?.status === 'active' ? n + tokens : 0.6, v.progress.stage !== 'done');
  }, [v.current, sol, v.progress.stage]);
  return (
    <div className="steps">
      <Step no="1" title="The constant" text="One key, made from 24 words. It signs your coins and derives every vault you will ever own."><KeyCeremony /></Step>
      <Step no="2" title="The register" text="Wallet and key sign each other once, in public. From then on anyone can check that your coins are yours." off={!unlocked}>
        {unlocked ? <Register /> : <Waiting>Create or unlock a Planck key first.</Waiting>}
      </Step>
      <Step no="3" title="The cavity" text="A vault address on Solana with no elliptic-curve key behind it. It opens once, to one hash-based signature, and what remains moves to the next vault." off={!unlocked}>
        {!unlocked ? <Waiting>Create or unlock a Planck key first.</Waiting>
          : !publicConfig.programId ? <Waiting>The vault program is not deployed on this site yet.</Waiting>
            : <Cavity v={v} connected={!!w.address} />}
      </Step>
      {unlocked && v.chain.length > 0 && <Step no="4" title="The chain" text="Every vault signs once and is then closed for good. Hatched plates are spent. A spent vault can still receive, and anything sent to it can be moved forward."><Chain v={v} /></Step>}
    </div>
  );
}

function Step({ no, title, text, off, children }: { no: string; title: string; text: string; off?: boolean; children: ReactNode }) {
  return <section className="step" data-off={off || undefined} aria-labelledby={`step-${no}`}><header><i>Step {no}</i><h2 id={`step-${no}`}>{title}</h2><p>{text}</p></header><div>{children}</div></section>;
}
const Waiting = ({ children }: { children: ReactNode }) => <p className="it" style={{ margin: 0, fontSize: 21 }}>{children}</p>;

function ConnectInline({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return <div className="row"><span>{text}</span><button type="button" className="btn" onClick={() => setOpen(true)}>Connect Wallet</button><WalletDialog open={open} onClose={() => setOpen(false)} /></div>;
}

function Register() {
  const r = useRegistration(), w = useWalletSummary(), a = useAction();
  if (!w.address) return <ConnectInline text="The register needs your wallet." />;
  if (r.conflict) return <Conflict />;
  if (r.status === 'unknown') return <Measuring>Reading the register…</Measuring>;
  if (r.status === 'registered') return (
    <dl className="dl" style={{ borderTop: '1px solid var(--hair-2)' }}>
      <div><dt>Registered to</dt><dd className="hex"><Copy text={w.address} label="wallet" /></dd></div>
      {r.cid && <div><dt>Document</dt><dd className="hex"><Copy text={r.cid} label="registration document" /></dd></div>}
    </dl>
  );
  return (
    <div>
      <p style={{ marginTop: 0 }}>Registering pins a short document signed by your Planck key, then writes its address to Solana in a memo signed by your wallet. It costs one transaction fee. The first registration of a wallet counts forever, so it cannot be changed later.</p>
      {a.error && <Failed detail={a.error} />}
      <div className="row" style={{ marginTop: 18 }}><button type="button" className="btn btn--solid" disabled={a.busy} onClick={() => void a.run(r.register)}>{a.busy ? 'Registering…' : 'Register this key'}</button><button type="button" className="link" onClick={r.refresh}>Read again</button></div>
      <p className="hint">If you skip this, it happens with your first coin.</p>
    </div>
  );
}

export function Conflict() {
  return <div className="notice" role="alert"><p><b style={{ fontWeight: 400, fontSize: '1.15em' }}>This wallet is bound to a different Planck key.</b> The first registration of a wallet counts forever. Import the phrase of that key, or connect another wallet. Emitting is blocked until then.</p></div>;
}

/* ───────────────────────── step 3 ───────────────────────── */

function Cavity({ v, connected }: { v: Vault; connected: boolean }) {
  const open = useAction();
  if (!v.current) return v.error ? <Failed detail={v.error} retry={v.refresh} /> : <Measuring>Looking for your vault…</Measuring>;
  const c = v.current;
  return (
    <div>
      {v.pendingWithdrawal && <Pending v={v} connected={connected} />}
      <div className="vault-id"><Qr text={c.pda} />
        <div>
          <p className="dim it" style={{ margin: 0 }}>Vault {c.index}{c.status === 'unopened' ? ', not opened yet' : ', sealed'}</p>
          <p className="mono" style={{ fontSize: 'clamp(15px, 1.25vw, 19px)', margin: '4px 0 8px', overflowWrap: 'anywhere' }}><Copy text={c.pda} label="vault address" /></p>
          <p className="hint" style={{ margin: 0 }}>You can send SOL or tokens to this address from anywhere. The address changes after each withdrawal, so copy it fresh.</p>
        </div>
      </div>
      <Assets assets={c.assets} />
      {v.error && <Failed detail={v.error} retry={v.refresh} />}
      {c.status === 'unopened' && (
        <div className="row" style={{ marginTop: 18 }}>
          {connected ? <button type="button" className="btn" disabled={open.busy} onClick={() => void open.run(v.open)}>{open.busy ? 'Opening…' : 'Open the vault on chain'}</button> : null}
          <span className="hint" style={{ margin: 0 }}>Optional. The first deposit made here opens it.</span>
          {open.error && <p className="err" role="alert">{open.error}</p>}
        </div>
      )}
      <div style={{ marginTop: 46 }}>
        {connected ? <div className="two"><Deposit v={v} /><Withdraw v={v} /></div> : <ConnectInline text="Deposits and withdrawals need a wallet to pay the network fee." />}
      </div>
      <Progress v={v} />
    </div>
  );
}

function Qr({ text }: { text: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { let on = true; void import('qrcode').then((q) => { if (on && ref.current) return q.toCanvas(ref.current, text, { margin: 0, width: 296, color: { dark: '#17140Fff', light: '#00000000' }, errorCorrectionLevel: 'M' }); }).then(() => { if (ref.current) ref.current.style.cssText = ''; }); return () => { on = false; }; }, [text]);
  return <canvas ref={ref} className="qr" width={296} height={296} role="img" aria-label="QR code of the vault address" />;
}

function Assets({ assets }: { assets: VaultAsset[] }) {
  const rows = assets.filter((a) => a.kind === 'sol' || a.amount !== '0');
  if (!rows.length) return <p className="it dim" style={{ margin: '22px 0 0' }}>Nothing inside.</p>;
  return (
    <table className="assets" style={{ marginTop: 26 }}><caption className="sr-only">Contents of the vault</caption>
      <thead><tr><th scope="col">Inside</th><th scope="col">Amount</th></tr></thead>
      <tbody>{rows.map((a) => <tr key={a.mint || 'sol'}><td>{a.symbol} <span className="dim it" style={{ fontSize: 17 }}>{a.name !== a.symbol ? a.name : ''}</span></td><td className="num" style={{ fontSize: 21 }}>{units(a.amount, a.decimals)}</td></tr>)}</tbody>
    </table>
  );
}

function Deposit({ v }: { v: Vault }) {
  const a = useAction(), [asset, setAsset] = useState(''), [amt, setAmt] = useState('');
  const tokens = v.walletAssets.filter((x) => x.kind !== 'sol'), t = tokens.find((x) => x.mint === asset);
  const go = (e: FormEvent) => { e.preventDefault(); void a.run(async () => { const s = asset ? await v.depositToken({ mint: asset, amount: amt }) : await v.depositSol(amt); setAmt(''); return s; }); };
  return (
    <form className="pane" onSubmit={go}><h3>Deposit</h3>
      <div className="field is-select"><label htmlFor="d-asset">Asset</label><select id="d-asset" value={asset} onChange={(e) => setAsset(e.target.value)}><option value="">SOL</option>{tokens.map((x) => <option key={x.mint} value={x.mint}>{x.symbol}, {x.name}</option>)}</select></div>
      <div className="field"><label htmlFor="d-amt">Amount {t && <button type="button" className="link" onClick={() => setAmt(unitsExact(t.amount, t.decimals))}>all {units(t.amount, t.decimals)}</button>}</label><input id="d-amt" inputMode="decimal" value={amt} placeholder="0.0" autoComplete="off" onChange={(e) => setAmt(e.target.value)} /></div>
      {a.error && <p className="err" role="alert">{a.error}</p>}
      {a.done && <p className="hint" role="status">Observed. <a href={explorerTx(a.done)} target="_blank" rel="noreferrer">See the transaction</a></p>}
      <button className="btn btn--wide" style={{ marginTop: 18 }} disabled={a.busy || !amt.trim()}>{a.busy ? 'Waiting for your wallet…' : 'Deposit'}</button>
    </form>
  );
}

const running = (s: WithdrawStage) => s !== 'idle' && s !== 'done' && s !== 'failed';

function Withdraw({ v }: { v: Vault }) {
  const c = v.current!, assets = c.assets.filter((a) => a.amount !== '0');
  const [asset, setAsset] = useState(''), [amt, setAmt] = useState(''), [to, setTo] = useState(''), [sure, setSure] = useState(false), [err, setErr] = useState<string | null>(null);
  const chosen = assets.find((x) => x.mint === asset) ?? assets[0], busy = running(v.progress.stage);
  useEffect(() => { setSure(false); }, [asset, amt, to]);
  const go = async (e: FormEvent) => { e.preventDefault(); if (!chosen || !sure) return; setErr(null); try { await v.withdraw({ mint: chosen.mint, amount: amt, recipient: to }); setAmt(''); setTo(''); } catch (x) { setErr(x instanceof Error ? x.message : 'Unknown error.'); } };
  if (v.pendingWithdrawal) return <div className="pane"><h3>Withdraw</h3><p className="it dim">Complete the unfinished withdrawal above first.</p></div>;
  if (c.status === 'unopened' || !chosen) return <div className="pane"><h3>Withdraw</h3><p className="it dim">There is nothing to withdraw yet.</p></div>;
  return (
    <form className="pane" onSubmit={(e) => void go(e)}><h3>Withdraw</h3>
      <div className="field is-select"><label htmlFor="w-asset">Asset</label><select id="w-asset" value={chosen.mint} onChange={(e) => setAsset(e.target.value)}>{assets.map((x) => <option key={x.mint || 'sol'} value={x.mint}>{x.symbol}, {x.name}</option>)}</select></div>
      <div className="field"><label htmlFor="w-amt">Amount <button type="button" className="link" onClick={() => setAmt(unitsExact(chosen.amount, chosen.decimals))}>all {units(chosen.amount, chosen.decimals)}</button></label><input id="w-amt" inputMode="decimal" value={amt} placeholder="0.0" autoComplete="off" onChange={(e) => setAmt(e.target.value)} /></div>
      <div className="field"><label htmlFor="w-to">To this Solana address</label><input id="w-to" className="is-mono" value={to} autoComplete="off" spellCheck={false} onChange={(e) => setTo(e.target.value)} /></div>
      <label className="toggle"><span><b>I have checked the address and the amount</b><span className="hint" style={{ display: 'block' }}>A vault can sign once. After it has signed, this withdrawal can only be finished, never changed.</span></span><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} /></label>
      {err && !busy && v.progress.stage !== 'failed' && <p className="err" role="alert">{err}</p>}
      <button className="btn btn--solid btn--wide" style={{ marginTop: 18 }} disabled={busy || !amt.trim() || !to.trim() || !sure}>{busy ? 'Measuring…' : 'Sign and withdraw'}</button>
      <p className="hint">Everything else in the vault stays yours: the rest moves on to vault {c.index + 1}.</p>
    </form>
  );
}

function Pending({ v, connected }: { v: Vault; connected: boolean }) {
  const p = v.pendingWithdrawal!, a = useAction(), skip = useAction(), [known, setKnown] = useState(false), asset = v.current?.assets.find((x) => x.mint === p.mint);
  // Part of this record can come from chain data that strangers may write, so the owner has to recognise it first.
  useEffect(() => { setKnown(false); }, [p.recipient, p.mint, p.amount]);
  return (
    <div className="notice" role="alert" style={{ marginBottom: 30 }}>
      <p style={{ fontFamily: 'var(--display)', fontSize: 32, lineHeight: 1.1 }}>This vault has an unfinished withdrawal. Complete it first.</p>
      <dl className="dl" style={{ margin: '14px 0 12px', borderTop: '1px solid var(--hair-2)' }}>
        <div><dt>Recipient</dt><dd className="hex">{p.recipient}</dd></div>
        <div><dt>Asset</dt><dd>{p.mint ? <>{asset?.symbol ?? 'Token'} <span className="hex" style={{ display: 'block' }}>{p.mint}</span></> : 'SOL'}</dd></div>
        <div><dt>Amount</dt><dd className="num">{asset ? units(p.amount, asset.decimals, asset.decimals) : p.mint ? `${p.amount} smallest units` : units(p.amount, 9, 9)}</dd></div>
      </dl>
      <p>Finishing it repeats the same signature, which is safe. Signing anything different with this vault would let others forge a withdrawal.</p>
      <label className="toggle" style={{ borderBottom: 0 }}><span><b>I recognise this recipient</b><span className="hint" style={{ display: 'block' }}>If you do not, stop here. Strangers can write to the chain too.</span></span><input type="checkbox" checked={known} onChange={(e) => setKnown(e.target.checked)} /></label>
      {a.error && v.progress.stage !== 'failed' && <p className="err" role="alert">{a.error}</p>}
      <div className="row">{connected ? <button type="button" className="btn btn--solid" disabled={!known || a.busy || running(v.progress.stage)} onClick={() => void a.run(v.resume)}>{a.busy ? 'Measuring…' : 'Resume'}</button> : <ConnectInline text="Connect a wallet to pay the fee." />}</div>
      {v.skippableAt != null && (
        <div style={{ borderTop: '1px solid var(--hair)', marginTop: 16, paddingTop: 12 }}>
          <p>If it keeps failing, it can be skipped from <time dateTime={new Date(v.skippableAt).toISOString()}>{new Date(v.skippableAt).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' })}</time>. Everything then moves to your next vault.</p>
          <div className="row"><button type="button" className="btn btn--small" disabled={!connected || skip.busy || a.busy || Date.now() < v.skippableAt || running(v.progress.stage)} onClick={() => void skip.run(v.skip)}>{skip.busy ? 'Skipping…' : 'Skip'}</button></div>
          {skip.error && <p className="err" role="alert">{skip.error}</p>}
        </div>
      )}
    </div>
  );
}

const STAGES: [WithdrawStage, string][] = [
  ['guard', 'Check that this vault has signed nothing else'], ['signing', 'Walk 67 hash chains'], ['wallet', 'Approve once in your wallet'], ['init', 'Open a buffer on chain'],
  ['chunk1', 'Write the signature, part 1 of 3'], ['chunk2', 'Write the signature, part 2 of 3'], ['chunk3', 'Write the signature, part 3 of 3'], ['withdraw', 'The program checks the signature and pays'],
];

function Progress({ v }: { v: Vault }) {
  const p = v.progress, last = useRef(0), box = useRef<HTMLDivElement>(null);
  const at = STAGES.findIndex(([s]) => s === p.stage);
  if (at >= 0) last.current = at;
  const started = p.stage !== 'idle';
  useEffect(() => { if (started) box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [started]);
  if (!started) return null;
  const reached = p.stage === 'done' ? STAGES.length : last.current;
  const chain = p.stage === 'guard' ? -1 : p.stage === 'signing' ? p.chain ?? -1 : reached > 1 ? 66 : -1;
  return (
    <div ref={box} className="dark" style={{ marginTop: 46, padding: 'clamp(18px, 2.4vw, 34px)' }}>
      <div className="wots" style={{ padding: 0 }}><WotsChains chain={chain} seed={v.current?.vaultId ?? ''} /></div>
      <p className="figcap"><b>Fig. 3 —</b>67 chains, 15 steps each. The signature is the point where each chain stops.</p>
      <ol className="stages" style={{ marginTop: 22 }}>{STAGES.map(([s, t], i) => <li key={s} data-s={i < reached ? 'done' : i === reached && p.stage !== 'failed' ? 'on' : 'wait'}><span>{t}</span><span>{i < reached ? 'done' : i === reached ? (p.stage === 'failed' ? 'stopped' : s === 'signing' && p.chain != null ? `${p.chain + 1}/67` : 'now') : ''}</span></li>)}</ol>
      <div aria-live="polite" style={{ marginTop: 18 }}>
        {p.stage === 'failed' ? <Failed detail={p.error ?? p.message} /> : <p style={{ margin: 0, fontFamily: 'var(--display)', fontStyle: 'italic', fontSize: 34, lineHeight: 1.1 }}>{p.message}</p>}
        {p.stage === 'done' && p.signature && <p style={{ margin: '8px 0 0' }}><a href={explorerTx(p.signature)} target="_blank" rel="noreferrer">See the transaction</a></p>}
        {(p.stage === 'done' || (p.stage === 'failed' && !v.pendingWithdrawal)) && <button type="button" className="btn btn--small" style={{ marginTop: 14 }} onClick={v.resetProgress}>Close this record</button>}
      </div>
    </div>
  );
}

/* ───────────────────────── step 4 ───────────────────────── */

function Chain({ v }: { v: Vault }) {
  const a = useAction(), [at, setAt] = useState<string | null>(null);
  const word = (s: VaultState) => (s.status === 'tombstone' ? 'spent' : s.status === 'active' ? 'current, sealed' : 'next, not opened');
  return (
    <div>
      <ol className="chain" tabIndex={0} aria-label="Vault chain">
        {v.chain.map((s) => {
          const left = s.status === 'tombstone' ? s.assets.filter((x) => x.amount !== '0') : [];
          return (
            <li key={s.vaultId}><div className="tomb" data-s={s.status}>
              <div><b className="num">{s.index}</b><br /><span>{word(s)}</span></div>
              <div><span className="hex" style={{ fontStyle: 'normal', fontSize: 12.5 }}><Copy text={s.pda} show={short(s.pda, 6, 6)} label={`address of vault ${s.index}`} /></span>
                {left.map((x) => <button key={x.mint || 'sol'} type="button" className="link" style={{ display: 'block', fontSize: 16, marginTop: 6, textAlign: 'left' }} disabled={a.busy} onClick={() => { setAt(s.vaultId + x.mint); void a.run(() => v.forward(s.index, x.mint || undefined)); }}>{a.busy && at === s.vaultId + x.mint ? 'Moving…' : `Forward ${units(x.amount, x.decimals)} ${x.symbol}`}</button>)}
              </div>
            </div></li>
          );
        })}
      </ol>
      {a.error && <p className="err" role="alert">{a.error}</p>}
      {a.done && <p className="hint" role="status">Observed. <a href={explorerTx(a.done)} target="_blank" rel="noreferrer">See the transaction</a></p>}
    </div>
  );
}
