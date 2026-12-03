import { spectralLines, type SpectralLine } from '@planck/crypto';
import type { CoinSummary } from '@/lib/types';
import { age } from '@/components/ui/format';

/** A coin plus what the page needs to draw it. Built on the server, so browsers never load the crypto package for the list. */
export interface CoinView extends CoinSummary { lines: SpectralLine[]; age: string }

export function toView(c: CoinSummary): CoinView {
  let lines: SpectralLine[] = [];
  if (c.planckAddress) try { lines = spectralLines(c.digest).map((l) => ({ wavelength: round(l.wavelength), intensity: round(l.intensity), width: round(l.width) })); } catch { /* a malformed digest draws an empty spectrum */ }
  return { ...c, lines, age: age(c.createdAt) };
}
const round = (n: number) => Math.round(n * 1000) / 1000;
