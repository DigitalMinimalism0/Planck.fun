'use client';
import { Children, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { IconArrow, IconBack, IconCheck, IconCopy } from '@/components/icons';

/** Left and right move between tabs, as in any tab list. */
function arrows(e: KeyboardEvent, at: number, n: number, go: (i: number) => void) {
  const to = e.key === 'ArrowRight' ? at + 1 : e.key === 'ArrowLeft' ? at - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
  if (to < 0 || to >= n) return;
  e.preventDefault(); go(to);
  (e.currentTarget.parentElement?.children[to] as HTMLElement | undefined)?.focus();
}

export interface StepTab { id: string; title: string; where: string }

/** One step at a time. Every panel is in the page from the start, so a link to #step-… opens the right one. */
export function Stepper({ label, steps, children }: { label: string; steps: StepTab[]; children: ReactNode }) {
  const [at, setAt] = useState(0), panels = Children.toArray(children), top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const read = () => { const i = steps.findIndex((s) => `#step-${s.id}` === location.hash); if (i >= 0) setAt(i); };
    read(); window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [steps]);
  const move = (i: number) => { setAt(i); const r = top.current?.getBoundingClientRect(); if (r && r.top < 130) window.scrollBy({ top: r.top - 140 }); };
  return (
    <div className="stepper" ref={top}>
      <div className="rail" role="tablist" aria-label={label}>
        {steps.map((s, i) => (
          <button key={s.id} type="button" role="tab" id={`tab-${s.id}`} aria-selected={i === at} aria-controls={`step-${s.id}`} tabIndex={i === at ? 0 : -1} data-done={i < at || undefined} onClick={() => setAt(i)} onKeyDown={(e) => arrows(e, at, steps.length, setAt)}>
            <b className="num">{i + 1}</b><span>{s.title}<small>{s.where}</small></span>
          </button>
        ))}
      </div>
      {panels.map((p, i) => <div key={steps[i].id} role="tabpanel" id={`step-${steps[i].id}`} aria-labelledby={`tab-${steps[i].id}`} hidden={i !== at} className="st-panel">{p}</div>)}
      <div className="st-foot">
        <button type="button" className="btn btn--small" disabled={at === 0} onClick={() => move(at - 1)}><IconBack size={15} />Back</button>
        <span className="num dim">{at + 1} / {steps.length}</span>
        {at < steps.length - 1
          ? <button type="button" className="btn btn--small btn--go" onClick={() => move(at + 1)}>Next: {steps[at + 1].title}<IconArrow size={15} /></button>
          : <a className="btn btn--small btn--go" href="#vault">On to the vault<IconArrow size={15} /></a>}
      </div>
    </div>
  );
}

/** Plain tabs for two versions of the same thing. */
export function Tabs({ label, names, children }: { label: string; names: string[]; children: ReactNode }) {
  const [at, setAt] = useState(0), id = useId(), panels = Children.toArray(children);
  return (
    <div className="tabs2">
      <div className="seg seg--s" role="tablist" aria-label={label}>
        {names.map((n, i) => <button key={n} type="button" role="tab" id={`${id}t${i}`} aria-selected={i === at} aria-controls={`${id}p${i}`} tabIndex={i === at ? 0 : -1} onClick={() => setAt(i)} onKeyDown={(e) => arrows(e, at, names.length, setAt)}>{n}</button>)}
      </div>
      {panels.map((p, i) => <div key={i} role="tabpanel" id={`${id}p${i}`} aria-labelledby={`${id}t${i}`} hidden={i !== at}>{p}</div>)}
    </div>
  );
}

/** Links to parts of the page. The one being read is marked, and a line shows how far down the page is. */
export function Spy({ label, links, bar }: { label: string; links: [string, string][]; bar?: boolean }) {
  const [on, setOn] = useState(''), [far, setFar] = useState(0), nav = useRef<HTMLElement>(null);
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      let cur = '';
      for (const [id] of links) { const el = document.getElementById(id); if (el && el.getBoundingClientRect().top <= 170) cur = id; }
      setOn(cur);
      const h = document.documentElement.scrollHeight - innerHeight;
      setFar(h > 0 ? Math.min(1, scrollY / h) : 0);
    };
    const ask = () => { frame ||= requestAnimationFrame(read); };
    read(); window.addEventListener('scroll', ask, { passive: true }); window.addEventListener('resize', ask);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', ask); window.removeEventListener('resize', ask); };
  }, [links]);
  // On a phone the bar scrolls sideways; keep the marked link in view.
  useEffect(() => {
    const n = nav.current, a = n?.querySelector<HTMLElement>('[aria-current]');
    if (bar && n && a) n.scrollTo({ left: a.offsetLeft - n.clientWidth / 2 + a.offsetWidth / 2 });
  }, [on, bar]);
  return (
    <nav ref={nav} className={bar ? 'spy spy--bar' : 'spy'} aria-label={label}>
      {links.map(([id, text]) => <a key={id} href={`#${id}`} aria-current={on === id ? 'location' : undefined}>{text}</a>)}
      {bar && <i aria-hidden="true" style={{ transform: `scaleX(${far})` }} />}
    </nav>
  );
}

export function CopyBtn({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="src-copy" onClick={() => { void navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1400); }); }}>
      {done ? <IconCheck size={14} /> : <IconCopy size={14} />}<span role="status">{done ? 'Copied' : 'Copy'}</span>
    </button>
  );
}
