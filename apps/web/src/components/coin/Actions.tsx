'use client';
import { useState } from 'react';
import { IconCheck, IconShare, IconStar } from '@/components/icons';
import { useStars } from '@/lib/client/stars';

/** Puts a coin on the visitor's own list. */
export function Star({ mint, name, text }: { mint: string; name: string; text?: boolean }) {
  const s = useStars(), on = s.has(mint);
  return (
    <button type="button" className={text ? 'btn btn--small star' : 'star star--pic'} aria-pressed={on} title={on ? 'Stop watching' : 'Watch this coin'}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); s.toggle(mint); }}>
      <IconStar size={text ? 15 : 14} fill={on ? 'currentColor' : 'none'} />{text ? (on ? 'Watching' : 'Watch') : <span className="sr-only">{on ? `Stop watching ${name}` : `Watch ${name}`}</span>}
    </button>
  );
}

/** Watch and share. Sharing uses the phone's own sheet where there is one, and copies the link everywhere else. */
export function CoinActions({ mint, name, symbol, site }: { mint: string; name: string; symbol: string; site: string }) {
  const [copied, setCopied] = useState(false), url = `${site.replace(/\/+$/, '')}/coin/${mint}`, text = `${name} ($${symbol}) on Planck.fun`;
  const share = async () => {
    const here = `${window.location.origin}/coin/${mint}`;
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ title: text, url: here }); } catch { /* closed */ } return; }
    try { await navigator.clipboard.writeText(here); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* no clipboard */ }
  };
  return (
    <div className="acts">
      <Star mint={mint} name={name} text />
      <button type="button" className="btn btn--small" onClick={() => void share()}>{copied ? <IconCheck size={15} /> : <IconShare size={15} />}{copied ? 'Link copied' : 'Share'}</button>
      <span className="sr-only" role="status">{copied ? 'Link copied' : ''}</span>
      <a className="btn btn--small" href={`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`} target="_blank" rel="noreferrer">Post on X</a>
    </div>
  );
}
