import { encodeAbiParameters, encodeFunctionData, keccak256, parseEventLogs, parseAbiParameters, type Address, type Hex, type Log } from 'viem';
import { ponsFactory, uniswap } from './abi';
import { deadline, minOut, NATIVE, type Call, type Reader } from './common';

/** Pons v3 on Robinhood Chain. Addresses from docs.ponsfamily.com and Uniswap's deployment list. */
export const PONS: Address = '0x134216dE473810945cD63d6c874e7a5c42E64ced';
export const PONS_HOOK: Address = '0xB496109611aAFb4F4B3792fff19F7bc80e5D65Cc';
export const PONS_ESCROW: Address = '0xBb7CfC31ce0f041D8C63C6A21d8C1076e29EE95C';
export const POOL_MANAGER: Address = '0x8366a39cc670b4001a1121b8f6a443a643e40951';
export const V4_QUOTER: Address = '0x8dc178efb8111bb0973dd9d722ebeff267c98f94';
export const STATE_VIEW: Address = '0xf3334192d15450cdd385c8b70e03f9a6bd9e673b';
export const ROUTER: Address = '0x8876789976decbfcbbbe364623c63652db8c0904';
export const PERMIT2: Address = '0x000000000022D473030F116dDEE9F6B43aC78BA3';
export const PONS_TAX_MAX = 1000;
const CONFIG = 0n; // the only launch configuration there is

export const ponsKey = (token: Address) => ({ currency0: NATIVE, currency1: token, fee: 0, tickSpacing: 200, hooks: PONS_HOOK });
const KEY = parseAbiParameters('(address currency0, address currency1, uint24 fee, int24 tickSpacing, address hooks)');
export const ponsPoolId = (token: Address): Hex => keccak256(encodeAbiParameters(KEY, [ponsKey(token)]));

export interface PonsLaunch { name: string; symbol: string; logo: string; description: string; twitter: string; website: string; creator: Address; salt: Hex; taxBps: number; firstBuy: bigint; economics: Hex; fee: bigint; minBuyOut?: bigint }
export const ponsTerms = async (c: Reader) => {
  const [economics, fee] = await Promise.all([
    c.readContract({ address: PONS, abi: ponsFactory, functionName: 'previewLaunchEconomics', args: [CONFIG, NATIVE] }),
    c.readContract({ address: PONS, abi: ponsFactory, functionName: 'launchFee' }),
  ]);
  return { economics, fee };
};
/** Creates the coin with its whole supply in a Uniswap pool and, with `firstBuy`, buys in the same transaction. */
export function ponsLaunch(p: PonsLaunch): Call {
  return {
    to: PONS, value: p.fee + p.firstBuy,
    data: encodeFunctionData({ abi: ponsFactory, functionName: 'launchTokenInstant', args: [{
      name: p.name, symbol: p.symbol, logo: p.logo, description: p.description, socials: { twitter: p.twitter, telegram: '', discord: '', website: p.website, farcaster: '' },
      creatorFeeRecipient: p.creator, creatorTaxBps: p.taxBps, buybackEnabled: false, expectedEconomics: p.economics, salt: p.salt,
    }, CONFIG, NATIVE, p.firstBuy, p.minBuyOut ?? 0n] }),
  };
}

export async function ponsQuote(c: Reader, token: Address, side: 'buy' | 'sell', amount: bigint): Promise<bigint> {
  if (amount <= 0n) return 0n;
  const r = await c.simulateContract({ address: V4_QUOTER, abi: uniswap, functionName: 'quoteExactInputSingle', args: [{ poolKey: ponsKey(token), zeroForOne: side === 'buy', exactAmount: amount, hookData: '0x' }] });
  return r.result[0];
}

const SWAP = parseAbiParameters('((address currency0, address currency1, uint24 fee, int24 tickSpacing, address hooks) poolKey, bool zeroForOne, uint128 amountIn, uint128 amountOutMinimum, bytes hookData)');
const CUR = parseAbiParameters('address, uint256');
const PERMIT = parseAbiParameters('((address token, uint160 amount, uint48 expiration, uint48 nonce) details, address spender, uint256 sigDeadline) permit, bytes signature');
export interface Permit { details: { token: Address; amount: bigint; expiration: number; nonce: number }; spender: Address; sigDeadline: bigint }
export const permit2Types = {
  PermitSingle: [{ name: 'details', type: 'PermitDetails' }, { name: 'spender', type: 'address' }, { name: 'sigDeadline', type: 'uint256' }],
  PermitDetails: [{ name: 'token', type: 'address' }, { name: 'amount', type: 'uint160' }, { name: 'expiration', type: 'uint48' }, { name: 'nonce', type: 'uint48' }],
} as const;
export const permit2Domain = { name: 'Permit2', chainId: 4663, verifyingContract: PERMIT2 } as const;

/** A swap in the coin's own pool. A sale also carries the signed permission to take the tokens. */
export function ponsSwap(token: Address, side: 'buy' | 'sell', amount: bigint, out: bigint, slippage: number, permit?: { permit: Permit; sig: Hex }): Call {
  const buy = side === 'buy', min = minOut(out, slippage);
  const params: Hex[] = [
    encodeAbiParameters(SWAP, [{ poolKey: ponsKey(token), zeroForOne: buy, amountIn: amount, amountOutMinimum: min, hookData: '0x' }]),
    encodeAbiParameters(CUR, [buy ? NATIVE : token, amount]),   // SETTLE_ALL
    encodeAbiParameters(CUR, [buy ? token : NATIVE, min]),      // TAKE_ALL
  ];
  const swap = encodeAbiParameters(parseAbiParameters('bytes, bytes[]'), ['0x060c0f', params]);
  const inputs: Hex[] = permit ? [encodeAbiParameters(PERMIT, [permit.permit, permit.sig]), swap] : [swap];
  return { to: ROUTER, value: buy ? amount : 0n, data: encodeFunctionData({ abi: uniswap, functionName: 'execute', args: [permit ? '0x0a10' : '0x10', inputs, deadline()] }) };
}

/** ETH per token from the pool. ETH is the first currency, so the pool's own price is tokens per ETH. */
export function ponsPrice(sqrtPriceX96: bigint): number {
  const x = Number(sqrtPriceX96) / 2 ** 96;
  return x > 0 ? 1 / (x * x) : 0;
}

export function ponsCreated(logs: Log[]) {
  const l = parseEventLogs({ abi: ponsFactory, eventName: 'TokenLaunchedInstant', logs: logs.filter((x) => x.address.toLowerCase() === PONS.toLowerCase()) })[0];
  return l ? { token: l.args.token.toLowerCase() as Address, creator: l.args.deployer.toLowerCase() as Address, pair: l.args.pairToken.toLowerCase() as Address } : null;
}

/** On chain, in the token's website field: the link whose last part is the commitment. */
export const commitUrl = (site: string, commitHex: string) => `${site.replace(/\/+$/, '')}/c/${commitHex}`;
export const commitIn = (website: string) => website.match(/\/c\/([0-9a-f]{48})\/?$/)?.[1] ?? null;
