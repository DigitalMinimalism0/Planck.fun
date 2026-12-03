// STUB (line C)
'use client';
import { useSyncExternalStore } from 'react';
import type { EmitProgress, WithdrawProgress } from '@/lib/types';
export interface StubState {
  wallet: string | null; connecting: boolean; key: 'none' | 'locked' | 'unlocked'; cid: string | null; opened: boolean; conflict: boolean;
  pending: { recipient: string; mint: string; amount: string } | null; emit: EmitProgress; withdraw: WithdrawProgress;
}
const initial: StubState = { wallet: null, connecting: false, key: 'none', cid: null, opened: false, conflict: false, pending: null, emit: { stage: 'idle', message: '' }, withdraw: { stage: 'idle', message: '' } };
let state = initial; let loaded = false;
const subs = new Set<() => void>();
function load() { if (loaded || typeof window === 'undefined') return; loaded = true; try { state = { ...initial, ...JSON.parse(localStorage.getItem('planck-stub') ?? '{}') }; } catch {} }
export function setStub(p: Partial<StubState>) { state = { ...state, ...p }; subs.forEach((f) => f()); }
export function useStub() { return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => { load(); return state; }, () => initial); }
export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
