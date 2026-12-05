import { describe, expect, it, vi } from 'vitest';
import { Keypair, PublicKey, SystemProgram, TransactionMessage } from '@solana/web3.js';
vi.mock('server-only', () => ({}));
import { candlesOf, windowOf, type Point } from '@/components/coin/chart';
import { tradeOf } from '@/lib/server/market';

const trader = Keypair.generate().publicKey, curve = Keypair.generate().publicKey, mint = Keypair.generate().publicKey.toBase58(), RENT = 2_000_000;
function tx(o: { pre: number; post: number; tokPre?: string; tokPost: string; err?: unknown; owner?: PublicKey }) {
  const message = new TransactionMessage({ payerKey: trader, recentBlockhash: PublicKey.default.toBase58(), instructions: [SystemProgram.transfer({ fromPubkey: trader, toPubkey: curve, lamports: 1 })] }).compileToV0Message();
  const keys = message.staticAccountKeys.map((k) => k.toBase58()), i = keys.indexOf(curve.toBase58());
  const at = (v: number) => keys.map((_, k) => (k === i ? v : 0)), bal = (amount?: string) => (amount === undefined ? [] : [{ accountIndex: 0, mint, owner: (o.owner ?? curve).toBase58(), uiTokenAmount: { amount } }]);
  return { slot: 9, blockTime: 1_800_000_000, transaction: { message, signatures: ['sig'] }, version: 0, meta: { err: o.err ?? null, loadedAddresses: { writable: [], readonly: [] }, preBalances: at(o.pre), postBalances: at(o.post), preTokenBalances: bal(o.tokPre), postTokenBalances: bal(o.tokPost) } } as any;
}
const read = (o: Parameters<typeof tx>[0]) => tradeOf(tx(o), mint, curve.toBase58(), RENT);

describe('trades read from the chain', () => {
  it('SOL in and tokens out is a buy', () => expect(read({ pre: RENT, post: RENT + 1e9, tokPre: '1000', tokPost: '400' })).toMatchObject({ side: 'buy', lamports: 1e9, tokens: 600, trader: trader.toBase58(), slot: 9 }));
  it('SOL out and tokens in is a sale', () => expect(read({ pre: RENT + 5e8, post: RENT + 1e8, tokPre: '400', tokPost: '900' })).toMatchObject({ side: 'sell', lamports: 4e8, tokens: 500 }));
  it('a first buy in the launch does not count the rent', () => expect(read({ pre: 0, post: RENT + 1e9, tokPost: String(10n ** 15n - 7n) })).toMatchObject({ side: 'buy', lamports: 1e9, tokens: 7 }));
  it('a launch without a buy is no trade', () => expect(read({ pre: 0, post: RENT, tokPost: String(10n ** 15n) })).toBeNull());
  it('a coin paired with another token is counted in SOL', () => {
    const q = Keypair.generate().publicKey.toBase58(), t = tx({ pre: RENT, post: RENT, tokPre: '1000', tokPost: '400' });
    const bal = (amount: string) => ({ accountIndex: 0, mint: q, owner: curve.toBase58(), uiTokenAmount: { amount } });
    t.meta.preTokenBalances.push(bal('100')); t.meta.postTokenBalances.push(bal('300'));
    expect(tradeOf(t, mint, curve.toBase58(), RENT, { mint: q, lamports: 50 })).toMatchObject({ side: 'buy', lamports: 10_000, tokens: 600 });
    expect(tradeOf(t, mint, curve.toBase58(), RENT)).toBeNull();
  });
  it('anything else is no trade', () => {
    expect(read({ pre: RENT, post: RENT + 1, tokPre: '5', tokPost: '5' })).toBeNull();
    expect(read({ pre: RENT, post: RENT + 1, tokPre: '5', tokPost: '9' })).toBeNull();
    expect(read({ pre: RENT, post: RENT + 1e9, tokPre: '9', tokPost: '5', err: { x: 1 } })).toBeNull();
  });
});

describe('chart', () => {
  const pts: Point[] = [[100, 10, 1], [200, 12, 1], [5000, 20, 2]];
  it('a window starts with the last known value and ends now', () => {
    const w = windowOf(pts, '1H', 6000);
    expect(w.from).toBe(2400);
    expect(w.pts).toEqual([[2400, 12, 0], [5000, 20, 2], [6000, 20, 0]]);
  });
  it('an empty history stays empty', () => expect(windowOf([], '24H', 6000).pts).toEqual([]));
  it('candles join, and keep their extremes and volume', () => {
    const c = candlesOf([[0, 10, 1], [10, 14, 1], [20, 8, 1], [60, 9, 2]], 0, 3600);
    expect(c).toHaveLength(2);
    expect(c[0]).toMatchObject({ o: 10, h: 14, l: 8, c: 8, v: 3 });
    expect(c[1]).toMatchObject({ o: 8, c: 9, v: 2 });
  });
});
