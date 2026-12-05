import { fromHex, verifyEvmProof, type EvmCheck, type EvmProof } from '@planck/crypto';
import { CHAINS, type EvmChain } from '../chains';
import { FLAP, flapCreated, flapMadeFrom } from './flap';
import { commitIn, PONS, ponsCreated } from './pons';
import { erc20, ponsToken } from './abi';
import { lower, type Reader } from './common';
import type { Address, Hex } from 'viem';

/** The launchpad contract that a launch is bound to, in lower case. */
export const padFactory = (chain: EvmChain): Address => lower(chain === 'bsc' ? FLAP : PONS);

/** What the chain says about a launch. */
export interface Launched { token: Address; creator: Address; name: string; symbol: string; block: number; commit: string | null; logo: string | null }

/** Reads a launch from its transaction. null = not visible yet. Throws when it is not a launch. */
export async function readLaunch(c: Reader, chain: EvmChain, hash: Hex): Promise<Launched | null> {
  const r = await c.getTransactionReceipt({ hash }).catch(() => null);
  if (!r) return null;
  if (r.status !== 'success') throw new Error('The transaction failed on chain.');
  if (chain === 'bsc') {
    const e = flapCreated(r.logs);
    if (!e) throw new Error('The transaction does not create a coin on Flap.');
    return { token: e.token, creator: e.creator, name: e.name, symbol: e.symbol, block: Number(r.blockNumber), commit: null, logo: null };
  }
  const e = ponsCreated(r.logs);
  if (!e) throw new Error('The transaction does not create a coin on Pons.');
  const [name, symbol, logo, socials] = await Promise.all([
    c.readContract({ address: e.token, abi: erc20, functionName: 'name' }), c.readContract({ address: e.token, abi: erc20, functionName: 'symbol' }),
    c.readContract({ address: e.token, abi: ponsToken, functionName: 'logo' }), c.readContract({ address: e.token, abi: ponsToken, functionName: 'socials' }),
  ]);
  return { token: e.token, creator: e.creator, name, symbol, block: Number(r.blockNumber), commit: commitIn(socials[3]), logo };
}

export interface TokenCheck { name: 'token'; ok: boolean; detail: string }
/** The signature fits the launch, and the token itself carries the signature. */
export function checkLaunch(chain: EvmChain, l: Launched, proof: EvmProof, image: string): { ok: boolean; checks: (EvmCheck | TokenCheck)[] } {
  const v = verifyEvmProof(proof, { chainId: CHAINS[chain].evm, factory: fromHex(padFactory(chain).slice(2)), creator: fromHex(l.creator.slice(2)), name: l.name, symbol: l.symbol, image });
  let ok = false;
  try { ok = chain === 'bsc' ? flapMadeFrom(l.token, fromHex(proof.salt)) : l.commit === proof.salt.slice(0, 48) && l.logo === image; } catch { /* stays false */ }
  const t: TokenCheck = { name: 'token', ok, detail: ok ? l.token : 'the token was not made from this signature' };
  return { ok: v.ok && ok, checks: [...v.checks, t] };
}
