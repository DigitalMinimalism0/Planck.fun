import { encodeAbiParameters, encodeFunctionData, parseEventLogs, toHex, type Address, type Hex, type Log } from 'viem';
import { cloneCodeHash, create2, fromHex, mineSalt } from '@planck/crypto';
import { flapPortal } from './abi';
import { minOut, NATIVE, ZERO32, type Call, type Reader } from './common';

/** Flap on BNB Chain. Addresses from docs.flap.sh, "Deployed contract addresses". */
export const FLAP: Address = '0xe2cE6ab80874Fa9Fa2aAE65D277Dd6B8e65C9De0';
const IMPL = { plain: '88881b6f03090462a969ec7f48385744eeb63333', tax: '024f18294970b5c76c0691b87f138a0317156422' };
/** Flap wants these endings. They tell a plain token from one with a tax. */
const SUFFIX = { plain: '8888', tax: '7777' };
export const FLAP_TAX_MAX = 1000;
const FOREVER = 3_153_600_000n; // 100 years, the longest the portal takes

const bare = (h: string) => fromHex(h.replace(/^0x/, '').toLowerCase());

export const flapMine = (taxed: boolean) => ({ deployer: bare(FLAP), initCodeHash: cloneCodeHash(fromHex(taxed ? IMPL.tax : IMPL.plain)), suffix: taxed ? SUFFIX.tax : SUFFIX.plain });
/** A salt that starts with the commitment and gives a token address with the ending Flap wants. About 65 000 tries. */
export function flapSalt(commit: Uint8Array, taxBps: number): { salt: Hex; token: Address } {
  const m = mineSalt({ commit, ...flapMine(taxBps > 0) });
  return { salt: toHex(m.salt), token: toHex(m.address) };
}
/** The token that the portal makes from a salt, plain or with a tax. */
export const flapToken = (salt: Uint8Array, taxed: boolean): Address => toHex(create2(bare(FLAP), salt, cloneCodeHash(fromHex(taxed ? IMPL.tax : IMPL.plain))));
/** Whether this token was made by the portal from this salt. */
export const flapMadeFrom = (token: string, salt: Uint8Array) => [false, true].some((t) => flapToken(salt, t) === token.toLowerCase());

export interface FlapLaunch { name: string; symbol: string; meta: string; salt: Hex; creator: Address; firstBuy: bigint; taxBps: number; commission?: Address }
/** Creates the coin and, with `firstBuy`, buys in the same transaction. */
export function flapLaunch(p: FlapLaunch): Call {
  const base = { name: p.name, symbol: p.symbol, meta: p.meta, dexThresh: 1, salt: p.salt, quoteToken: NATIVE, quoteAmt: p.firstBuy, permitData: '0x' as Hex, extensionID: ZERO32, extensionData: '0x' as Hex, dexId: 0 };
  const data = p.taxBps > 0
    ? encodeFunctionData({ abi: flapPortal, functionName: 'newTokenV6', args: [{ ...base, migratorType: 1, beneficiary: p.creator, lpFeeProfile: 0, buyTaxRate: p.taxBps, sellTaxRate: p.taxBps, taxDuration: FOREVER, antiFarmerDuration: 259_200n, mktBps: 10_000, deflationBps: 0, dividendBps: 0, lpBps: 0, minimumShareBalance: 0n, dividendToken: NATIVE, commissionReceiver: p.commission ?? NATIVE, tokenVersion: 6 }] })
    : encodeFunctionData({ abi: flapPortal, functionName: 'newTokenV7', args: [{ ...base, migratorType: 3, buyTaxRate: 0, sellTaxRate: 0, taxDuration: 0n, antiFarmerDuration: 0n, commissionReceiver: NATIVE, tokenVersion: 7, feeConfigs: [{ feeType: 2, bps: 10_000, marketingAddress: NATIVE, dividendToken: NATIVE, minimumShareBalance: 10_000n * 10n ** 18n }, NONE, NONE, NONE] }] });
  return { to: FLAP, data, value: p.firstBuy };
}
const NONE = { feeType: 0, bps: 0, marketingAddress: NATIVE, dividendToken: NATIVE, minimumShareBalance: 0n };

/** What a trade gives right now. It is a call that changes state, so it is simulated. */
export async function flapQuote(c: Reader, token: Address, side: 'buy' | 'sell', amount: bigint): Promise<bigint> {
  if (amount <= 0n) return 0n;
  const r = await c.simulateContract({ address: FLAP, abi: flapPortal, functionName: 'quoteExactInput', args: [{ inputToken: side === 'buy' ? NATIVE : token, outputToken: side === 'buy' ? token : NATIVE, inputAmount: amount }] });
  return r.result;
}
export function flapSwap(token: Address, side: 'buy' | 'sell', amount: bigint, out: bigint, slippage: number, permit: Hex = '0x'): Call {
  return {
    to: FLAP, value: side === 'buy' ? amount : 0n,
    data: encodeFunctionData({ abi: flapPortal, functionName: 'swapExactInput', args: [{ inputToken: side === 'buy' ? NATIVE : token, outputToken: side === 'buy' ? token : NATIVE, inputAmount: amount, minOutputAmount: minOut(out, slippage), permitData: permit }] }),
  };
}
/** The permission to take the tokens of one sale, signed instead of sent as its own transaction (EIP-2612). */
export const flapPermitTypes = { Permit: [{ name: 'owner', type: 'address' }, { name: 'spender', type: 'address' }, { name: 'value', type: 'uint256' }, { name: 'nonce', type: 'uint256' }, { name: 'deadline', type: 'uint256' }] } as const;
export function flapPermitData(owner: Address, value: bigint, until: bigint, sig: Hex): Hex {
  const r = `0x${sig.slice(2, 66)}` as Hex, s = `0x${sig.slice(66, 130)}` as Hex, v = parseInt(sig.slice(130, 132), 16);
  return encodeAbiParameters([{ type: 'address' }, { type: 'address' }, { type: 'uint256' }, { type: 'uint256' }, { type: 'uint8' }, { type: 'bytes32' }, { type: 'bytes32' }], [owner, FLAP, value, until, v < 27 ? v + 27 : v, r, s]);
}

/** The launch inside a receipt, or null. Only events of the portal itself count. */
export function flapCreated(logs: Log[]) {
  const l = parseEventLogs({ abi: flapPortal, eventName: 'TokenCreated', logs: logs.filter((x) => x.address.toLowerCase() === FLAP.toLowerCase()) })[0];
  return l ? { token: l.args.token.toLowerCase() as Address, creator: l.args.creator.toLowerCase() as Address, name: l.args.name, symbol: l.args.symbol, meta: l.args.meta } : null;
}
