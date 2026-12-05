import type { EvmChain } from '../chains';

/** Flap sells this many tokens before the coin graduates. A larger first buy gets these, and the rest of the money comes back. */
const FLAP_CURVE = 800_000_000n * 10n ** 18n;

/** What a first buy brings. Both launchpads start every coin at the same fixed price (checked by e2e/local/evm.mts). */
export function quoteFirst(chain: EvmChain, wei: bigint, taxBps: number): bigint {
  if (chain === 'bsc') {
    // Flap's curve: (r + eth) · (supply + h − sold) = k. The fee is 1.25%, or 1% and the tax.
    const r = 6_140_000_000_000_000_000n, all = 1_107_036_752n * 10n ** 18n, k = r * all;
    const left = k / (r + (wei * BigInt(taxBps ? 9900 - taxBps : 9875)) / 10_000n) + 1n, out = all > left ? all - left : 0n;
    return out > FLAP_CURVE ? FLAP_CURVE : out;
  }
  // Pons: the whole supply lies in one pool that opens at a fixed price.
  // The first buy pays no fee.
  const sqrt = Math.sqrt(1.0001 ** 202_000), L = 1e9 / sqrt, next = 1 / (1 / sqrt + Number(wei) / 1e18 / L);
  return BigInt(Math.floor(L * (sqrt - next))) * 10n ** 18n;
}
