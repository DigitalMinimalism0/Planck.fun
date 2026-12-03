import { compact, usd } from '@/components/ui/format';
import type { CoinSummary } from '@/lib/types';

export function marketCapText(c: CoinSummary): string {
  if (!c.market) return 'Not read';
  return c.market.marketCapUsd != null ? usd(c.market.marketCapUsd) : `${compact(c.market.marketCapSol)} SOL`;
}
