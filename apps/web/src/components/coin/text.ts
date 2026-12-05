import { compact, usd } from '@/components/ui/format';
import { CHAINS } from '@/lib/chains';
import type { CoinSummary } from '@/lib/types';

export function marketCapText(c: CoinSummary): string {
  if (!c.market || !c.market.marketCap) return '—';
  return c.market.marketCapUsd != null ? usd(c.market.marketCapUsd) : `${compact(c.market.marketCap)} ${CHAINS[c.chain].coin}`;
}
