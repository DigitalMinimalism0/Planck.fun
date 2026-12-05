'use client';
import { lazy, Suspense, useEffect, useState } from 'react';
import type { ChainId } from '@/lib/chains';
import { Island } from './Island';
import { DeskShell, EmitShell, MineShell } from './shells';

const Root = lazy(() => import('./WalletRoot'));
/** Mounted once in the layout. Waits for the page to load and fall quiet, or for the first touch, key or pointer. */
export function WalletRootLoader() {
  const [go, setGo] = useState(false);
  useEffect(() => {
    const start = () => setGo(true), events = ['pointerdown', 'pointermove', 'keydown', 'touchstart'] as const;
    let t = 0;
    const idle = () => { t = window.setTimeout(() => { if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 1500 }); else start(); }, 900); };
    events.forEach((n) => window.addEventListener(n, start, { once: true, passive: true }));
    if (document.readyState === 'complete') idle(); else window.addEventListener('load', idle, { once: true });
    return () => { clearTimeout(t); events.forEach((n) => window.removeEventListener(n, start)); window.removeEventListener('load', idle); };
  }, []);
  return go ? <Suspense fallback={null}><Root /></Suspense> : null;
}

const none = {};
const Account = lazy(() => import('@/components/site/Account'));
export const AccountIsland = () => <Island comp={Account} props={none} fallback={<button className="btn" disabled>Connect</button>} />;

const Emit = lazy(() => import('@/components/emit/EmitDesk'));
export const EmitIsland = ({ fee }: { fee: number }) => <Island comp={Emit} props={{ fee }} fallback={<EmitShell />} />;

const Trade = lazy(() => import('@/components/coin/TradePanel'));
export const TradeIsland = ({ mint, symbol, chain }: { mint: string; symbol: string; chain: ChainId }) => <Island comp={Trade} props={{ mint, symbol, chain }} fallback={<div className="skel" style={{ height: 322 }} aria-busy="true" aria-label="Loading" />} />;

const Desk = lazy(() => import('@/components/hohlraum/Desk'));
export const DeskIsland = () => <Island comp={Desk} props={none} fallback={<DeskShell />} />;

const Mine = lazy(() => import('@/components/me/MyCoins'));
export const MineIsland = () => <Island comp={Mine} props={none} fallback={<MineShell />} />;

const Admin = lazy(() => import('@/components/admin/AdminDesk'));
export const AdminIsland = () => <Island comp={Admin} props={none} fallback={<div className="skel" style={{ height: 240 }} aria-busy="true" aria-label="Loading" />} />;
