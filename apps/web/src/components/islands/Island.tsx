'use client';
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { addSlot, removeSlot, updateSlot } from './registry';

/** `comp` should be a React.lazy component, defined once at module level. */
export function Island<P extends object>({ comp, props, fallback, className }: { comp: ComponentType<P>; props: P; fallback: ReactNode; className?: string }) {
  const el = useRef<HTMLDivElement>(null), id = useRef(0), [ready, setReady] = useState(false), first = useRef(props);
  useEffect(() => {
    if (!el.current) return;
    id.current = addSlot({ el: el.current, Comp: comp, props: first.current, ready: () => setReady(true) });
    return () => { removeSlot(id.current); setReady(false); };
  }, [comp]);
  const key = JSON.stringify(props);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (id.current) updateSlot(id.current, props); }, [key]);
  return <div className={className}>{!ready && fallback}<div ref={el} hidden={!ready} /></div>;
}
