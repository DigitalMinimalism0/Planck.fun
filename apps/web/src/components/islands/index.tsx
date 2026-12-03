'use client';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Measuring } from '@/components/ui/bits';
import { Island } from './Island';

const Root = lazy(() => import('./WalletRoot'));
/** Mounted once in the layout. Waits until the page has painted. */
export function WalletRootLoader() {
  const [go, setGo] = useState(false);
  useEffect(() => { const t = requestAnimationFrame(() => setTimeout(() => setGo(true), 60)); return () => cancelAnimationFrame(t); }, []);
  return go ? <Suspense fallback={null}><Root /></Suspense> : null;
}

const none = {};
const Account = lazy(() => import('@/components/site/Account'));
export const AccountIsland = () => <Island comp={Account} props={none} fallback={<div className="head-right"><a className="badge" href="/hohlraum"><b>No constant</b>Planck key</a><button className="btn" disabled>Connect Wallet</button></div>} />;

const Emit = lazy(() => import('@/components/emit/EmitDesk'));
export const EmitIsland = ({ fee }: { fee: number }) => <Island comp={Emit} props={{ fee }} fallback={<div className="wrap"><Measuring /></div>} />;

const Trade = lazy(() => import('@/components/coin/TradePanel'));
export const TradeIsland = ({ mint, symbol, graduated }: { mint: string; symbol: string; graduated: boolean }) => <Island comp={Trade} props={{ mint, symbol, graduated }} fallback={<Measuring />} />;

const Desk = lazy(() => import('@/components/hohlraum/Desk'));
export const DeskIsland = () => <Island comp={Desk} props={none} fallback={<div className="wrap"><Measuring /></div>} />;
