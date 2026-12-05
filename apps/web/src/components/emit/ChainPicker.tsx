'use client';
import { CHAIN_LIST, type ChainId } from '@/lib/chains';
import { ChainIcon } from '@/components/coin/parts';

/** The first choice of a launch: which chain, and so which launchpad. */
export function ChainPicker({ value, onPick }: { value: ChainId; onPick: (c: ChainId) => void }) {
  return (
    <div className="chains" role="radiogroup" aria-label="Chain">
      {CHAIN_LIST.map((c) => (
        <button key={c.id} type="button" role="radio" aria-checked={value === c.id} onClick={() => onPick(c.id)}>
          <ChainIcon chain={c.id} size={28} /><span><b>{c.name}</b><small>on {c.pad}</small></span>
        </button>
      ))}
    </div>
  );
}
