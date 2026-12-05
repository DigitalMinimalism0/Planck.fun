import { describe, expect, it, vi } from 'vitest';
import { fromHex, generateEntropy, launchCommit, launchDigest, planckAddress, slhKeygen, slhSign, toHex, type EvmProof } from '@planck/crypto';
import { decodeFunctionData, toHex as hex0x } from 'viem';
vi.mock('server-only', () => ({}));
import { CHAINS, isChain, padCoinUrl, txOf, type EvmChain } from '@/lib/chains';
import { flapPortal, ponsFactory } from '@/lib/evm/abi';
import { minOut, ZERO32 } from '@/lib/evm/common';
import { quoteFirst } from '@/lib/evm/first';
import { FLAP, flapLaunch, flapMadeFrom, flapSalt, flapSwap, flapToken } from '@/lib/evm/flap';
import { commitIn, commitUrl, ponsLaunch, ponsPrice, ponsSwap, ROUTER } from '@/lib/evm/pons';
import { checkLaunch, padFactory, type Launched } from '@/lib/evm/proof';
import { confirmEvmSchema, parse, prepareEvmSchema } from '@/lib/server/validate';

const creator = `0x${'11'.repeat(20)}` as const, image = 'ipfs://bafkreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy', E18 = 10n ** 18n;
const keys = slhKeygen(generateEntropy());
function signed(chain: EvmChain, tax = 0): { l: Launched; proof: EvmProof } {
  const d = launchDigest({ chainId: CHAINS[chain].evm, factory: fromHex(padFactory(chain).slice(2)), creator: fromHex(creator.slice(2)), name: 'Ultraviolet', symbol: 'UV', image });
  const sig = slhSign(d, keys.secretKey), commit = launchCommit(keys.publicKey, d, sig);
  const m = chain === 'bsc' ? flapSalt(commit, tax) : { salt: hex0x(new Uint8Array([...commit, ...new Uint8Array(8)])), token: creator };
  return {
    l: { token: m.token, creator, name: 'Ultraviolet', symbol: 'UV', block: 1, commit: chain === 'bsc' ? null : toHex(commit), logo: chain === 'bsc' ? null : image },
    proof: { v: 2, scheme: 'SLH-DSA-SHA2-128s', address: planckAddress(keys.publicKey), slhPk: toHex(keys.publicKey), digest: toHex(d), sig: toHex(sig), salt: m.salt.slice(2) },
  };
}
const bad = (chain: EvmChain, l: Launched, p: EvmProof, img = image) => { const r = checkLaunch(chain, l, p, img), names = r.checks.filter((c) => !c.ok).map((c) => c.name); expect(r.ok).toBe(names.length === 0); return names; };

describe('a launch and its signature', () => {
  it('Flap: the address comes from the signature and has the right ending', () => {
    const { l, proof } = signed('bsc'), t = signed('bsc', 300);
    expect(l.token).toMatch(/8888$/); expect(t.l.token).toMatch(/7777$/);
    expect(bad('bsc', l, proof)).toEqual([]);
    expect(bad('bsc', t.l, t.proof)).toEqual([]);
    expect(bad('bsc', { ...l, token: creator }, proof)).toEqual(['token']);
    expect(bad('bsc', { ...l, name: 'Other' }, proof)).toEqual(['digest', 'signature', 'salt']);
    expect(flapMadeFrom(l.token, new Uint8Array(32))).toBe(false);
    expect(flapToken(fromHex(proof.salt), false)).toBe(l.token);
  }, 120_000);
  it('Pons: the token carries the commitment and the signed picture', () => {
    const { l, proof } = signed('robinhood');
    expect(bad('robinhood', l, proof)).toEqual([]);
    expect(bad('robinhood', { ...l, commit: null }, proof)).toEqual(['token']);
    expect(bad('robinhood', { ...l, logo: 'ipfs://other' }, proof)).toEqual(['token']);
    expect(bad('robinhood', { ...l, creator: `0x${'22'.repeat(20)}` }, proof)).toEqual(['digest', 'signature', 'salt']);
  }, 60_000);
  it('the link with the commitment is read back', () => {
    const c = 'ab'.repeat(24);
    expect(commitUrl('https://planck.fun/', c)).toBe(`https://planck.fun/c/${c}`);
    expect(commitIn(commitUrl('https://planck.fun', c))).toBe(c);
    expect(commitIn('https://planck.fun/c/123')).toBeNull();
  });
});

describe('what the wallet is asked to sign', () => {
  const base = { name: 'Ultraviolet', symbol: 'UV', meta: 'cid', salt: ZERO32, creator, firstBuy: E18 };
  it('Flap: a plain coin, or one whose whole tax goes to the creator', () => {
    const plain = flapLaunch({ ...base, taxBps: 0 }), tax = flapLaunch({ ...base, taxBps: 300 });
    expect([plain.to, plain.value, tax.value]).toEqual([FLAP, E18, E18]);
    const a = decodeFunctionData({ abi: flapPortal, data: plain.data }), b = decodeFunctionData({ abi: flapPortal, data: tax.data });
    expect(a.functionName).toBe('newTokenV7'); expect(b.functionName).toBe('newTokenV6');
    expect(b.args![0]).toMatchObject({ beneficiary: creator, buyTaxRate: 300, sellTaxRate: 300, mktBps: 10_000, commissionReceiver: '0x0000000000000000000000000000000000000000' });
  });
  it('Pons: the fee is paid on top of the first buy', () => {
    const c = ponsLaunch({ ...base, logo: image, description: '', twitter: '', website: 'w', taxBps: 100, economics: ZERO32, fee: 5n });
    expect(c.value).toBe(E18 + 5n);
    const d = decodeFunctionData({ abi: ponsFactory, data: c.data });
    expect(d.args![0]).toMatchObject({ creatorFeeRecipient: creator, creatorTaxBps: 100, logo: image });
  });
  it('a trade never accepts less than the slippage allows, and only a buy sends money', () => {
    expect(minOut(1000n, 3)).toBe(970n);
    expect(flapSwap(creator, 'buy', 7n, 1000n, 3).value).toBe(7n);
    expect(flapSwap(creator, 'sell', 7n, 1000n, 3).value).toBe(0n);
    expect((decodeFunctionData({ abi: flapPortal, data: flapSwap(creator, 'sell', 7n, 1000n, 1).data }).args![0] as any).minOutputAmount).toBe(990n);
    expect(ponsSwap(creator, 'sell', 7n, 1000n, 3)).toMatchObject({ to: ROUTER, value: 0n });
  });
});

describe('prices', () => {
  it('a first buy grows with the money and shrinks with the tax', () => {
    expect(quoteFirst('bsc', 0n, 0)).toBeLessThan(E18);
    expect(quoteFirst('bsc', E18, 0)).toBeGreaterThan(quoteFirst('bsc', E18 / 2n, 0));
    expect(quoteFirst('bsc', E18, 300)).toBeLessThan(quoteFirst('bsc', E18, 0));
    expect(quoteFirst('robinhood', E18, 0)).toBeGreaterThan(quoteFirst('robinhood', E18 / 2n, 0));
    // measured on a copy of the chain
    expect(quoteFirst('bsc', 10n * E18, 0)).toBe(682609299157040274742428972n);
    expect(quoteFirst('bsc', 15n * E18, 300)).toBe(776111452229795520934761441n);
    expect(quoteFirst('bsc', 25n * E18, 0)).toBe(800_000_000n * E18);
    expect(quoteFirst('robinhood', 1000n * E18, 0)).toBeLessThan(1_000_000_000n * E18);
  });
  it('the price of a pool', () => {
    expect(ponsPrice(0n)).toBe(0);
    expect(ponsPrice(2n ** 96n)).toBe(1);
    expect(ponsPrice(2n ** 97n)).toBe(0.25);
  });
});

describe('input', () => {
  it('chains are only the three that exist', () => {
    expect(['solana', 'bsc', 'robinhood'].every(isChain)).toBe(true);
    expect(['toString', 'constructor', 'eth', '', null].some(isChain)).toBe(false);
  });
  it('links', () => {
    expect(txOf('0xab:12')).toBe('0xab');
    expect(padCoinUrl('0xab', 'bsc')).toBe('https://flap.sh/bnb/0xab');
  });
  it('a launch is refused when something is off', () => {
    const ok = { chain: 'bsc', creator: creator.toUpperCase().replace('0X', '0x'), name: 'U', symbol: 'U', imageCid: image.slice(7), slhPk: 'ab'.repeat(32), sig: 'ab'.repeat(7856), salt: 'ab'.repeat(32) };
    expect(parse(prepareEvmSchema, ok).creator).toBe(creator);
    for (const x of [{ chain: 'solana' }, { creator: '0x1' }, { name: 'x'.repeat(33) }, { name: 'a‮b' }, { salt: 'ab' }, { twitter: 'javascript:alert(1)' }]) expect(() => parse(prepareEvmSchema, { ...ok, ...x })).toThrow();
    expect(() => parse(confirmEvmSchema, { chain: 'bsc', hash: '0x12', proof: image.slice(7) })).toThrow();
  });
});
