'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { usePlanckKey } from '@/lib/client/planck-key';
import { useRegistration } from '@/lib/client/registration';
import { useVault } from '@/lib/client/vault';
import { useWalletSummary } from '@/lib/client/wallet';
import { publicConfig } from '@/lib/config';
import type { VaultAsset, VaultState, WithdrawStage } from '@/lib/types';
import { Copy, Failed, Measuring, useAction } from '@/components/ui/bits';
import { explorerTx, short, units, unitsExact } from '@/components/ui/format';
import { ConnectButton } from '@/components/site/Account';
import { Cavity, setCavity } from '@/viz/Cavity';
import { WotsChains } from '@/viz/Trees';
import { KeyCard, KeyCeremony } from './KeyCeremony';
import { GoodToKnow, HowSteps } from './HowVault';
import { VaultIntro } from './VaultIntro';

type Vault = ReturnType<typeof useVault>;
type Tab = 'deposit' | 'withdraw';

/** The whole vault page. useVault is called once here, because each call keeps its own state. */
export default function Desk() {
  const k = usePlanckKey(), w = useWalletSummary(), v = useVault();
  const [tab, setTab] = useState<Tab>('deposit');
  const sol = v.current?.assets.find((a) => a.kind === 'sol');
  useEffect(() => {
    const n = sol ? Number(sol.amount) / 1e9 : 0;
    const tokens = v.current?.assets.some((a) => a.kind !== 'sol' && a.amount !== '0') ? 2 : 0;
    setCavity(v.current?.status === 'active' ? n + tokens : 0.6, v.progress.stage !== 'done');
  }, [v.current, sol, v.progress.stage]);

  if (k.status !== 'unlocked') return <VaultIntro title={k.status === 'locked' ? 'Unlock your quantum key' : 'Start with your quantum key'}><KeyCeremony /></VaultIntro>;
  if (!publicConfig.programId) return <NotOpen />;
  const c = v.current;
  if (!c) return v.error ? <Failed detail={v.error} retry={v.refresh} /> : <Measuring>Looking for your vault…</Measuring>;
  const connected = !!w.address, tokens = c.assets.filter((a) => a.kind !== 'sol' && a.amount !== '0');
  return (
    <div className="stack" style={{ gap: 20 }}>
      {v.pendingWithdrawal && <Pending v={v} connected={connected} />}
      <section className="vhero" aria-label="What is in your vault">
        <div className="cv"><Cavity /></div>
        <p>In your vault</p>
        <div className="sum num">{units(sol?.amount ?? '0', 9)}<small>SOL</small>{tokens.length > 0 && <small>+ {tokens.length === 1 ? `${units(tokens[0].amount, tokens[0].decimals, 2)} ${tokens[0].symbol}` : `${tokens.length} tokens`}</small>}</div>
        <p className="small">Vault {c.index}{c.status === 'unopened' && Number(sol?.amount ?? 0) === 0 && !tokens.length ? ', ready for its first deposit' : ', locked'}</p>
      </section>
      <div className="cols" style={{ marginTop: 0 }}>
        <div className="stack" style={{ gap: 18 }}>
          <section className="card" aria-label="Deposit and withdraw">
            <div className="seg" role="tablist" aria-label="Deposit or withdraw" style={{ marginBottom: 18 }}>
              <button type="button" role="tab" aria-selected={tab === 'deposit'} onClick={() => setTab('deposit')}>Deposit</button>
              <button type="button" role="tab" aria-selected={tab === 'withdraw'} onClick={() => setTab('withdraw')}>Withdraw</button>
            </div>
            {tab === 'deposit' ? <Deposit v={v} connected={connected} /> : <Withdraw v={v} connected={connected} />}
          </section>
          <Progress v={v} />
          {v.error && <Failed detail={v.error} retry={v.refresh} />}
          <section className="card" aria-labelledby="inside"><h2 id="inside">Inside</h2><Assets assets={c.assets} /></section>
          <section className="card"><details className="howd"><summary>How the vault works</summary><HowSteps /><GoodToKnow /></details></section>
          {v.chain.length > 1 && <section className="card" aria-labelledby="chain"><h2 id="chain">Your vaults so far</h2><p className="dim small" style={{ margin: '0 0 12px' }}>A vault is used for one withdrawal, then closed for good. If a closed one still holds something, press Move to bring it to the next vault.</p><Chain v={v} /></section>}
        </div>
        <aside><Side v={v} /></aside>
      </div>
    </div>
  );
}

/** The key is ready, but this site has no vault program: say so, and use the space to explain the vault. */
function NotOpen() {
  return (
    <div className="cols" style={{ marginTop: 0 }}>
      <div className="stack" style={{ gap: 18 }}>
        <section className="card"><h2>The vault is not open yet</h2><p style={{ margin: 0 }}>You cannot deposit or withdraw on this site yet. There is nothing for you to do now. Your quantum key is ready for when it opens.</p></section>
        <section className="card" aria-labelledby="how"><h2 id="how">How the vault will work</h2><HowSteps /></section>
        <section className="card" aria-labelledby="know"><h2 id="know">Good to know</h2><GoodToKnow /></section>
      </div>
      <aside><Side v={null} /></aside>
    </div>
  );
}

function Side({ v }: { v: Vault | null }) {
  return (
    <>
      {v?.current && <section className="card" aria-labelledby="receive"><h2 id="receive">Receive</h2>
        <div className="stack" style={{ gap: 12, marginTop: 8, justifyItems: 'center' }}><Qr text={v.current.pda} /><p className="hex vault-id" style={{ margin: 0, textAlign: 'center' }}><Copy text={v.current.pda} label="vault address" /></p></div>
        <p className="hint" style={{ marginTop: 10 }}>Send SOL or tokens here from anywhere. The address changes after each withdrawal, so copy it fresh.</p>
      </section>}
      <section className="card" aria-labelledby="link"><h2 id="link">Wallet link</h2><div style={{ marginTop: 6 }}><Register /></div></section>
      <section className="card" aria-labelledby="key"><h2 id="key">Quantum key</h2><div style={{ marginTop: 6 }}><KeyCard /></div></section>
    </>
  );
}

function Register() {
  const r = useRegistration(), w = useWalletSummary(), a = useAction();
  if (!w.address) return <div className="stack" style={{ gap: 10 }}><p className="dim small" style={{ margin: 0 }}>Connect the wallet you launch coins with.</p><ConnectButton /></div>;
  if (r.conflict) return <Conflict />;
  if (r.error) return <Failed title="Could not check the link." detail={r.error} retry={r.refresh} />;
  if (r.status === 'unknown') return <Measuring>Checking…</Measuring>;
  if (r.status === 'registered') return (
    <dl className="dl">
      <div><dt>Linked to</dt><dd className="hex"><Copy text={w.address} show={short(w.address, 6, 6)} label="wallet" /></dd></div>
      {r.cid && <div><dt>Proof</dt><dd className="hex"><Copy text={r.cid} show={short(r.cid, 6, 6)} label="link document" /></dd></div>}
    </dl>
  );
  return (
    <div className="stack" style={{ gap: 12 }}>
      <p className="dim small" style={{ margin: 0 }}>Links this key to your wallet in public, so anyone can check that your coins are yours. It can be done once and never changed. Your first launch does it for you.</p>
      {a.error && <Failed detail={a.error} />}
      <div className="row"><button type="button" className="btn" disabled={a.busy} onClick={() => void a.run(r.register)}>{a.busy ? 'Linking…' : 'Link now'}</button><button type="button" className="link" onClick={r.refresh}>Check again</button></div>
    </div>
  );
}

export function Conflict() {
  return <div className="note note--bad" role="alert"><p><b>This wallet is linked to a different quantum key.</b> A link can never be changed. Use the 24 words of that key, or connect another wallet. You cannot launch until then.</p></div>;
}

function Qr({ text }: { text: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { let on = true; void import('qrcode').then((q) => { if (on && ref.current) return q.toCanvas(ref.current, text, { margin: 0, width: 296, color: { dark: '#0B0E14ff', light: '#00000000' }, errorCorrectionLevel: 'M' }); }).then(() => { if (ref.current) ref.current.style.cssText = ''; }); return () => { on = false; }; }, [text]);
  return <canvas ref={ref} className="qr" width={296} height={296} role="img" aria-label="QR code of the vault address" />;
}

function Assets({ assets }: { assets: VaultAsset[] }) {
  const rows = assets.filter((a) => a.amount !== '0');
  if (!rows.length) return <p className="dim" style={{ margin: 0 }}>Nothing yet.</p>;
  return (
    <table className="assets"><caption className="sr-only">Contents of the vault</caption>
      <tbody>{rows.map((a) => <tr key={a.mint || 'sol'}><td>{a.symbol} {a.name !== a.symbol && <span className="dim">{a.name}</span>}</td><td className="num">{units(a.amount, a.decimals)}</td></tr>)}</tbody>
    </table>
  );
}

function Deposit({ v, connected }: { v: Vault; connected: boolean }) {
  const a = useAction(), [asset, setAsset] = useState(''), [amt, setAmt] = useState('');
  const tokens = v.walletAssets.filter((x) => x.kind !== 'sol'), t = tokens.find((x) => x.mint === asset);
  const go = (e: FormEvent) => { e.preventDefault(); void a.run(async () => { const s = asset ? await v.depositToken({ mint: asset, amount: amt }) : await v.depositSol(amt); setAmt(''); return s; }); };
  if (!connected) return <div className="stack"><p style={{ margin: 0 }}>Connect a wallet to deposit from it. Or send straight to the vault address under Receive.</p><div><ConnectButton /></div></div>;
  return (
    <form className="stack" onSubmit={go}>
      <div className="two">
        <div className="field"><label htmlFor="d-asset">What</label><select id="d-asset" value={asset} onChange={(e) => setAsset(e.target.value)}><option value="">SOL</option>{tokens.map((x) => <option key={x.mint} value={x.mint}>{x.symbol}, {x.name}</option>)}</select></div>
        <div className="field"><label htmlFor="d-amt">How much {t && <button type="button" className="link" onClick={() => setAmt(unitsExact(t.amount, t.decimals))}>All {units(t.amount, t.decimals)}</button>}</label><input id="d-amt" inputMode="decimal" value={amt} placeholder="0" autoComplete="off" onChange={(e) => setAmt(e.target.value)} /></div>
      </div>
      {a.error && <p className="err" role="alert">{a.error}</p>}
      {a.done && <p className="note note--ok" role="status" style={{ margin: 0 }}>Deposited. <a className="a" href={explorerTx(a.done)} target="_blank" rel="noreferrer">See the transaction</a></p>}
      <button className="btn btn--go btn--big btn--wide" disabled={a.busy || !amt.trim()}>{a.busy ? 'Waiting for your wallet…' : 'Deposit'}</button>
    </form>
  );
}

const running = (s: WithdrawStage) => s !== 'idle' && s !== 'done' && s !== 'failed';

function Withdraw({ v, connected }: { v: Vault; connected: boolean }) {
  const c = v.current!, w = useWalletSummary(), assets = c.assets.filter((a) => a.amount !== '0');
  const [asset, setAsset] = useState(''), [amt, setAmt] = useState(''), [to, setTo] = useState(''), [sure, setSure] = useState(false), [err, setErr] = useState<string | null>(null);
  const chosen = assets.find((x) => x.mint === asset) ?? assets[0], busy = running(v.progress.stage);
  useEffect(() => { setSure(false); }, [asset, amt, to]);
  const go = async (e: FormEvent) => { e.preventDefault(); if (!chosen || !sure) return; setErr(null); try { await v.withdraw({ mint: chosen.mint, amount: amt, recipient: to }); setAmt(''); setTo(''); } catch (x) { setErr(x instanceof Error ? x.message : 'Unknown error.'); } };
  if (v.pendingWithdrawal) return <p className="dim" style={{ margin: 0 }}>Finish the withdrawal at the top of the page first.</p>;
  if (!chosen) return <p className="dim" style={{ margin: 0 }}>There is nothing to withdraw yet.</p>;
  if (!connected) return <div className="stack"><p style={{ margin: 0 }}>Connect any wallet. It pays the network fee.</p><div><ConnectButton /></div></div>;
  return (
    <form className="stack" onSubmit={(e) => void go(e)}>
      <div className="two">
        <div className="field"><label htmlFor="w-asset">What</label><select id="w-asset" value={chosen.mint} onChange={(e) => setAsset(e.target.value)}>{assets.map((x) => <option key={x.mint || 'sol'} value={x.mint}>{x.symbol}, {x.name}</option>)}</select></div>
        <div className="field"><label htmlFor="w-amt">How much <button type="button" className="link" onClick={() => setAmt(unitsExact(chosen.amount, chosen.decimals))}>All {units(chosen.amount, chosen.decimals)}</button></label><input id="w-amt" inputMode="decimal" value={amt} placeholder="0" autoComplete="off" onChange={(e) => setAmt(e.target.value)} /></div>
      </div>
      <div className="field"><label htmlFor="w-to">Send to {w.address && to !== w.address && <button type="button" className="link" onClick={() => setTo(w.address!)}>My wallet</button>}</label><input id="w-to" className="mono" value={to} placeholder="Solana address" autoComplete="off" spellCheck={false} onChange={(e) => setTo(e.target.value)} /></div>
      <label className="check"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} /><span><b>I have checked the address and the amount</b><small>Once signed, this withdrawal can be finished but never changed.</small></span></label>
      {err && !busy && v.progress.stage !== 'failed' && <p className="err" role="alert">{err}</p>}
      <button className="btn btn--go btn--big btn--wide" disabled={busy || !amt.trim() || !to.trim() || !sure}>{busy ? 'Withdrawing…' : 'Withdraw'}</button>
      <p className="hint">The rest of {chosen.symbol}{chosen.mint ? ' and all SOL' : ''} moves to your next vault, number {c.index + 1}. Other tokens wait in this one until you press Move.</p>
    </form>
  );
}

function Pending({ v, connected }: { v: Vault; connected: boolean }) {
  const p = v.pendingWithdrawal!, a = useAction(), skip = useAction(), [known, setKnown] = useState(false), asset = v.current?.assets.find((x) => x.mint === p.mint);
  // Part of this record can come from chain data that strangers may write, so the owner has to recognise it first.
  useEffect(() => { setKnown(false); }, [p.recipient, p.mint, p.amount]);
  return (
    <section className="card" role="alert" style={{ borderColor: 'var(--blue)', boxShadow: '0 0 0 1px var(--blue)' }}>
      <h2>A withdrawal is not finished</h2>
      <p style={{ margin: '4px 0 8px' }}>Finish it before you do anything else with this vault. Finishing repeats the same signature, which is safe.</p>
      <dl className="dl">
        <div><dt>Send to</dt><dd className="hex">{p.recipient}</dd></div>
        <div><dt>What</dt><dd>{p.mint ? <>{asset?.symbol ?? 'Token'} <span className="hex" style={{ display: 'block' }}>{p.mint}</span></> : 'SOL'}</dd></div>
        <div><dt>How much</dt><dd className="num">{asset ? units(p.amount, asset.decimals, asset.decimals) : p.mint ? `${p.amount} smallest units` : units(p.amount, 9, 9)}</dd></div>
      </dl>
      <div className="stack" style={{ marginTop: 14 }}>
        <label className="check"><input type="checkbox" checked={known} onChange={(e) => setKnown(e.target.checked)} /><span><b>I recognise this address</b><small>If you do not, stop here. Strangers can write to the chain too.</small></span></label>
        {a.error && v.progress.stage !== 'failed' && <p className="err" role="alert">{a.error}</p>}
        <div>{connected ? <button type="button" className="btn btn--go" disabled={!known || a.busy || running(v.progress.stage)} onClick={() => void a.run(v.resume)}>{a.busy ? 'Finishing…' : 'Finish the withdrawal'}</button> : <ConnectButton>Connect a wallet to pay the fee</ConnectButton>}</div>
        {v.skippableAt != null && (
          <div className="note">
            <p>If it keeps failing, you can skip it from <time dateTime={new Date(v.skippableAt).toISOString()}>{new Date(v.skippableAt).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' })}</time>. Everything then moves to your next vault.</p>
            <button type="button" className="btn btn--small" style={{ marginTop: 8 }} disabled={!connected || skip.busy || a.busy || Date.now() < v.skippableAt || running(v.progress.stage)} onClick={() => void skip.run(v.skip)}>{skip.busy ? 'Skipping…' : 'Skip it'}</button>
            {skip.error && <p className="err" role="alert">{skip.error}</p>}
          </div>
        )}
      </div>
    </section>
  );
}

const STAGES: [WithdrawStage, string][] = [
  ['guard', 'Check that this vault has signed nothing else'], ['signing', 'Make the one-time signature'], ['wallet', 'You approve once in your wallet'], ['init', 'Open a place for the signature'],
  ['chunk1', 'Upload the signature, part 1 of 3'], ['chunk2', 'Upload the signature, part 2 of 3'], ['chunk3', 'Upload the signature, part 3 of 3'], ['withdraw', 'The vault checks it and pays'],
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
    <section ref={box} className="card stack" aria-label="Progress of the withdrawal" style={{ gap: 14 }}>
      <div className="wots"><WotsChains chain={chain} seed={v.current?.vaultId ?? ''} /></div>
      <ol className="stages">{STAGES.map(([s, t], i) => <li key={s} data-s={i < reached ? 'done' : i === reached && p.stage !== 'failed' ? 'on' : 'wait'}><span>{t}</span><span>{i < reached ? 'done' : i === reached ? (p.stage === 'failed' ? 'stopped' : s === 'signing' && p.chain != null ? `${p.chain + 1}/67` : 'now') : ''}</span></li>)}</ol>
      <div aria-live="polite">
        {p.stage === 'failed' ? <Failed title="The withdrawal stopped." detail={p.error ?? p.message} /> : p.stage === 'done' ? <p className="note note--ok" style={{ margin: 0 }}><b>Withdrawn.</b> {p.signature && <a className="a" href={explorerTx(p.signature)} target="_blank" rel="noreferrer">See the transaction</a>}</p> : <p className="dim" style={{ margin: 0 }}>Keep this page open.</p>}
      </div>
      {(p.stage === 'done' || (p.stage === 'failed' && !v.pendingWithdrawal)) && <div><button type="button" className="btn btn--small" onClick={v.resetProgress}>Close</button></div>}
    </section>
  );
}

function Chain({ v }: { v: Vault }) {
  const a = useAction(), [at, setAt] = useState<string | null>(null);
  const word = (s: VaultState) => (s.status === 'tombstone' ? 'closed' : s.status === 'active' ? 'in use' : 'next');
  return (
    <div className="stack" style={{ gap: 10 }}>
      <ol className="chain">
        {v.chain.map((s) => {
          const left = s.status === 'tombstone' ? s.assets.filter((x) => x.amount !== '0') : [];
          return (
            <li key={s.vaultId} data-s={s.status}>
              <span><b style={{ fontWeight: 650 }}>Vault {s.index}</b> <span className="dim">{word(s)}</span></span>
              <span className="row">
                {left.map((x) => <button key={x.mint || 'sol'} type="button" className="btn btn--small" disabled={a.busy} onClick={() => { setAt(s.vaultId + x.mint); void a.run(() => v.forward(s.index, x.mint || undefined)); }}>{a.busy && at === s.vaultId + x.mint ? 'Moving…' : `Move ${units(x.amount, x.decimals)} ${x.symbol}`}</button>)}
                <span className="hex"><Copy text={s.pda} show={short(s.pda, 6, 6)} label={`address of vault ${s.index}`} /></span>
              </span>
            </li>
          );
        })}
      </ol>
      {a.error && <p className="err" role="alert">{a.error}</p>}
      {a.done && <p className="note note--ok" role="status" style={{ margin: 0 }}>Moved. <a className="a" href={explorerTx(a.done)} target="_blank" rel="noreferrer">See the transaction</a></p>}
    </div>
  );
}
