'use client';
import { useSyncExternalStore, type ComponentType } from 'react';

/**
 * Wallet code is heavy, so it must not delay the first paint. Anything that needs the wallet is an "island": the page
 * renders its placeholder at once, and one lazily loaded <AppProviders> tree fills every placeholder through a portal.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface Slot { id: number; el: HTMLElement; Comp: ComponentType<any>; props: object; ready: () => void }

let slots: Slot[] = [], next = 1;
const subs = new Set<() => void>(), EMPTY: Slot[] = [];
const emit = () => subs.forEach((f) => f());
export const addSlot = (s: Omit<Slot, 'id'>) => { const id = next++; slots = [...slots, { ...s, id }]; emit(); return id; };
export const updateSlot = (id: number, props: object) => { const s = slots.find((x) => x.id === id); if (s && s.props !== props) { slots = slots.map((x) => (x.id === id ? { ...x, props } : x)); emit(); } };
export const removeSlot = (id: number) => { slots = slots.filter((x) => x.id !== id); emit(); };
export const useSlots = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => slots, () => EMPTY);
