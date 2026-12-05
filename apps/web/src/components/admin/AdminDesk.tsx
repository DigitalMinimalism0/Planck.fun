'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import bs58 from 'bs58';
import { ConnectButton, useWallets } from '@/components/site/Account';
import { Ava } from '@/components/coin/Ava';
import { ChainIcon, PairIcon } from '@/components/coin/parts';
import { IconCheck, IconCross, IconPlus, IconSearch, IconShield } from '@/components/icons';
import { Failed, Measuring } from '@/components/ui/bits';
import { age, explorerAccount, short, usd } from '@/components/ui/format';
import { useFees } from '@/lib/client/fees';
import { useEvmFees } from '@/lib/client/fees-evm';
import { isChain } from '@/lib/chains';
import { ADMIN_HOURS, adminMessage, type AdminCoin } from '@/lib/shared/admin';

const KEY = 'planck-admin';
interface Pass { wallet: string; header: string; expires: number }
const readPass = (wallet: string | null): Pass | null => {
  try { const p = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Pass | null; return p && p.wallet === wallet && p.expires > Date.now() + 60_000 ? p : null; } catch { return null; }
};

async function call<T>(pass: Pass, url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, { method: body === undefined ? 'GET' : 'POST', headers: { 'x-admin': pass.header, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) sessionStorage.removeItem(KEY);
  if (!r.ok) throw new Error(j.error || `The server answered ${r.status}.`);
  return j as T;
}

/** The admin page. The wallet signs a short text; the server checks it on every request. */
export default function AdminDesk() {
  const w = useWallets(), { signMessage } = useWallet();
  const [pass, setPass] = useState<Pass | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [denied, setDenied] = useState(false);
  useEffect(() => { setPass(readPass(w.solana)); setDenied(false); setError(null); }, [w.solana]);

  const signIn = async () => {
    if (!w.solana || !signMessage) { setError('This wallet cannot sign a message. Use Phantom, Solflare or Backpack.'); return; }
    setBusy(true); setError(null); setDenied(false);
    try {
      const now = Date.now(), m = { host: location.host, wallet: w.solana, issued: now, expires: now + ADMIN_HOURS * 3_600_000 };
      const message = adminMessage(m), sig = await signMessage(new TextEncoder().encode(message));
      const p = { wallet: w.solana, expires: m.expires, header: btoa(JSON.stringify({ message, signature: bs58.encode(sig) })) };
      await call(p, '/api/admin/me');
      sessionStorage.setItem(KEY, JSON.stringify(p)); setPass(p);
    } catch (e) {
      const t = e instanceof Error ? e.message : String(e);
      if (/not an admin/i.test(t)) setDenied(true); else setError(/reject|denied|cancel/i.test(t) ? 'The wallet did not sign.' : t);
    } finally { setBusy(false); }
  };
  const signOut = () => { sessionStorage.removeItem(KEY); setPass(null); };

  if (!w.solana) return (
    <div className="panel adm-gate"><IconShield size={30} /><h2>Admin</h2><p>Connect the admin wallet to go on.</p><ConnectButton need="solana">Connect admin wallet</ConnectButton></div>
  );
  if (!pass) return (
    <div className="panel adm-gate"><IconShield size={30} /><h2>Sign in as admin</h2>
      <p>Your wallet signs a short text. It costs nothing and moves no funds. The sign-in lasts {ADMIN_HOURS} hours in this tab.</p>
      <p className="mono small dim">{short(w.solana, 6, 6)}</p>
      {denied ? <p className="err" role="alert">This wallet is not an admin. Connect the admin wallet.</p>
        : <button type="button" className="btn btn--go" disabled={busy} onClick={() => void signIn()}>{busy ? 'Waiting for your wallet…' : 'Sign in'}</button>}
      {error && <p className="err" role="alert">{error}</p>}
    </div>
  );
  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="adm-who"><IconShield size={18} /><span>Signed in as <b className="mono">{short(pass.wallet, 6, 6)}</b> until {new Date(pass.expires).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span><button type="button" className="btn btn--small" onClick={signOut}>Sign out</button></div>
      <Funds />
      <ListCoin pass={pass} />
      <Coins pass={pass} />
    </div>
  );
}

const pretty = (s: string) => { const n = Number(s); return n.toLocaleString('en-US', { maximumFractionDigits: n >= 1 ? 4 : 9 }); };

/** What the admin wallet can claim: creator fees of the coins it launched. The vault program has no admin and no fee. */
function Funds() {
  const w = useWallets(), f = useFees([]), g = useEvmFees();
  const total = (f.fees ?? []).reduce((s, x) => s + (x.pair.priceUsd ? Number(x.amount) * x.pair.priceUsd : 0), 0);
  return (
    <>
      <section className="fees" aria-labelledby="adm-fees">
        <div><h2 id="adm-fees">Creator fees on pump.fun</h2>
          {!f.fees ? <Measuring>Reading what pump.fun holds for this wallet…</Measuring>
            : !f.fees.length ? <p>Nothing to claim right now.</p>
              : <><p className="fees-sum num">{total > 0 ? usd(total) : `${pretty(f.fees[0].amount)} ${f.fees[0].pair.symbol}`}</p><ul>{f.fees.map((x) => <li key={x.pair.mint} className="num"><PairIcon pair={x.pair} size={18} />{pretty(x.amount)} {x.pair.symbol}</li>)}</ul></>}
        </div>
        <div className="fees-b"><button type="button" className="btn btn--white" disabled={f.busy || !f.fees?.length} onClick={() => void f.claim()}>{f.busy ? 'Waiting for your wallet…' : 'Claim to this wallet'}</button><button type="button" className="btn btn--line" disabled={f.busy} onClick={() => void f.refresh()}>Refresh</button></div>
      </section>
      {w.evm && <section className="fees" aria-labelledby="adm-fees2">
        <div><h2 id="adm-fees2">Creator fees on Robinhood Chain</h2>
          {g.wei === null ? <Measuring>Reading what Pons holds…</Measuring> : g.wei === 0n ? <p>Nothing to claim right now.</p> : <p className="fees-sum num">{pretty(g.text)} ETH</p>}
        </div>
        <div className="fees-b"><button type="button" className="btn btn--white" disabled={g.busy || !g.wei} onClick={() => void g.claim()}>{g.busy ? 'Waiting for your wallet…' : 'Claim'}</button><button type="button" className="btn btn--line" disabled={g.busy} onClick={() => void g.refresh()}>Refresh</button></div>
      </section>}
      {f.error && <Failed detail={f.error} />}
      {g.error && <Failed detail={g.error} />}
    </>
  );
}

/** Puts a pump.fun coin on the board as a platform coin, by its contract address. */
function ListCoin({ pass }: { pass: Pass }) {
  const [ca, setCa] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ ok: boolean; text: string; mint?: string } | null>(null);
  const go = async () => {
    const t = ca.replace(/\s+/g, '');
    if (!t) { setMsg({ ok: false, text: 'Paste the coin’s contract address (CA) in the box first.' }); return; }
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(t)) { setMsg({ ok: false, text: 'That is not a Solana contract address. It is 32 to 44 letters and digits, such as …pump.' }); return; }
    setBusy(true); setMsg(null);
    try {
      const r = await call<{ mint: string; name: string; symbol: string; added: boolean }>(pass, '/api/admin/list', { mint: t });
      setMsg({ ok: true, mint: r.mint, text: `${r.name} (${r.symbol}) ${r.added ? 'is now on the board as a platform coin.' : 'was already listed. It is now a platform coin, and shown.'}` });
      setCa(''); window.dispatchEvent(new Event('planck-admin-changed'));
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); } finally { setBusy(false); }
  };
  return (
    <form className="card adm-list" onSubmit={(e) => { e.preventDefault(); void go(); }}>
      <h2>List a pump.fun coin as a platform coin</h2>
      <div className="row" style={{ flexWrap: 'nowrap' }}>
        <input className="adm-ca" aria-label="Contract address" value={ca} onChange={(e) => setCa(e.target.value)} placeholder="Contract address (CA) on pump.fun" autoComplete="off" spellCheck={false} maxLength={120} style={{ flex: 1, minWidth: 0 }} />
        <button className="btn btn--go" disabled={busy}><IconPlus size={16} />{busy ? 'Reading the chain…' : 'List'}</button>
      </div>
      {msg && <p className={msg.ok ? 'adm-ok' : 'err'} role={msg.ok ? 'status' : 'alert'}>{msg.ok && <IconCheck size={14} />}{msg.text}{msg.mint && <> <Link href={`/coin/${msg.mint}`}>Open it</Link></>}</p>}
    </form>
  );
}

type Filter = 'all' | 'shown' | 'hidden' | 'platform';
/** Every coin, hidden ones too. Hide takes a coin off the board and its page; Show puts it back. */
function Coins({ pass }: { pass: Pass }) {
  const [q, setQ] = useState(''), [query, setQuery] = useState(''), [filter, setFilter] = useState<Filter>('all');
  const [coins, setCoins] = useState<AdminCoin[] | null>(null), [error, setError] = useState<string | null>(null), [working, setWorking] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try { setCoins((await call<{ coins: AdminCoin[] }>(pass, `/api/admin/coins?q=${encodeURIComponent(query)}`)).coins); } catch (e) { setError(e instanceof Error ? e.message : String(e)); setCoins([]); }
  }, [pass, query]);
  useEffect(() => { void load(); const f = () => void load(); window.addEventListener('planck-admin-changed', f); return () => window.removeEventListener('planck-admin-changed', f); }, [load]);

  const change = async (c: AdminCoin, x: { hidden?: boolean; platform?: boolean }) => {
    setWorking(c.mint); setError(null);
    try { await call(pass, '/api/admin/coins', { mint: c.mint, ...x }); setCoins((l) => l?.map((y) => (y.mint === c.mint ? { ...y, ...x } : y)) ?? l); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setWorking(null); }
  };
  const shown = (coins ?? []).filter((c) => filter === 'all' || (filter === 'hidden' ? c.hidden : filter === 'shown' ? !c.hidden : c.platform));
  const n = (f: Filter) => (coins ?? []).filter((c) => f === 'all' || (f === 'hidden' ? c.hidden : f === 'shown' ? !c.hidden : c.platform)).length;

  return (
    <section className="panel" aria-labelledby="adm-coins">
      <div className="ctl"><h2 id="adm-coins">Coins on the board</h2>
        <form className="row adm-search" onSubmit={(e) => { e.preventDefault(); setQuery(q); }}>
          <input aria-label="Search coins" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, symbol, address or creator" autoComplete="off" spellCheck={false} />
          <button className="btn" aria-label="Search"><IconSearch size={16} /></button>
        </form>
      </div>
      <div className="adm-tabs" role="tablist">{(['all', 'shown', 'hidden', 'platform'] as const).map((f) => <button key={f} type="button" role="tab" aria-selected={filter === f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>{f === 'all' ? 'All' : f === 'shown' ? 'On the board' : f === 'hidden' ? 'Hidden' : 'Platform'}<span className="num">{n(f)}</span></button>)}</div>
      {error && <div style={{ padding: '0 16px' }}><Failed detail={error} /></div>}
      {!coins ? <div style={{ padding: 16 }}><Measuring /></div>
        : !shown.length ? <div className="empty empty--s"><h3>No coins here</h3></div>
          : <div className="list"><table className="adm-tbl">
            <thead><tr><th>Coin</th><th>Creator</th><th>Launched</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{shown.map((c) => (
              <tr key={c.mint} className={c.hidden ? 'is-hidden' : ''}>
                <td><span className="nm"><Ava src={c.image} digest={c.mint} name="" size={32} /><span><Link href={`/coin/${c.mint}`} prefetch={false}><b>{c.name}</b></Link> <span className="dim">{c.symbol}</span><br /><span className="mono small dim">{isChain(c.chain) && <ChainIcon chain={c.chain} size={14} />} {short(c.mint, 5, 5)}</span></span></span></td>
                <td><a className="mono small" href={explorerAccount(c.creator, isChain(c.chain) ? c.chain : 'solana')} target="_blank" rel="noreferrer">{short(c.creator, 4, 4)}</a></td>
                <td className="small dim">{age(c.createdAt)}</td>
                <td><span className="adm-tags">{c.hidden ? <span className="tag tag--warn">Hidden</span> : <span className="tag tag--up">On the board</span>}{c.platform && <span className="tag tag--blue">Platform</span>}{c.signed && <span className="tag">Signed</span>}</span></td>
                <td><span className="adm-acts">
                  <button type="button" className="btn btn--small" disabled={working === c.mint} onClick={() => void change(c, { hidden: !c.hidden })}>{c.hidden ? <><IconPlus size={14} />Show</> : <><IconCross size={14} />Hide</>}</button>
                  {c.chain === 'solana' && !c.own && <button type="button" className="btn btn--small" disabled={working === c.mint} onClick={() => void change(c, { platform: !c.platform })}>{c.platform ? 'Unmark' : 'Platform'}</button>}
                </span></td>
              </tr>
            ))}</tbody>
          </table></div>}
    </section>
  );
}
