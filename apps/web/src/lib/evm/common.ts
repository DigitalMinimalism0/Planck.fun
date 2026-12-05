import { type Address, type Hex, type PublicClient, type Transport, type Chain } from 'viem';

/** A transaction that a wallet can send. */
export interface Call { to: Address; data: Hex; value: bigint }
export type Reader = PublicClient<Transport, Chain | undefined>;

export const NATIVE: Address = '0x0000000000000000000000000000000000000000';
export const ZERO32: Hex = `0x${'00'.repeat(32)}`;
export const SUPPLY = 1_000_000_000; // every coin of both launchpads
export const BPS = 10_000n;
/** Least accepted output for a slippage in percent. */
export const minOut = (out: bigint, slippage: number) => (out * (BPS - BigInt(Math.round(slippage * 100)))) / BPS;
export const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const lower = (a: string) => a.toLowerCase() as Address;
export const deadline = (minutes = 20) => BigInt(Math.floor(Date.now() / 1000) + minutes * 60);
