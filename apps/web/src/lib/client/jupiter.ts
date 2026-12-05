'use client';
import { PublicKey, TransactionInstruction } from '@solana/web3.js';
import { getAssociatedTokenAddressSync, NATIVE_MINT, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token';

/** Swaps through Jupiter. The instructions come from its server, so they are checked here before anybody signs them. */
const BASES = ['https://lite-api.jup.ag/swap/v1', 'https://api.jup.ag/swap/v1'];
const JUP = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
const ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL', BUDGET = 'ComputeBudget111111111111111111111111111111', SYSTEM = '11111111111111111111111111111111';

export interface JupQuote { inputMint: string; outputMint: string; inAmount: string; outAmount: string; otherAmountThreshold: string; slippageBps: number; priceImpactPct: string; routePlan: { swapInfo: { label?: string } }[] }
interface RawIx { programId: string; accounts: { pubkey: string; isSigner: boolean; isWritable: boolean }[]; data: string }
class Refused extends Error {}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let last: unknown;
  for (const b of BASES) {
    try {
      const r = await fetch(b + path, { ...init, signal: AbortSignal.timeout(12_000) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) return j as T;
      // 4xx other than "too many": the other host would say the same.
      if (r.status < 429) throw new Refused(j.error || `The swap service answered ${r.status}.`);
      last = new Error('The swap service is busy. Try again in a moment.');
    } catch (e) { if (e instanceof Refused) throw e; last = e; }
  }
  throw last;
}

/** null = there is no route between the two. */
export async function jupQuote(o: { input: string; output: string; amount: bigint; slippageBps: number }): Promise<JupQuote | null> {
  const q = new URLSearchParams({ inputMint: o.input, outputMint: o.output, amount: o.amount.toString(), slippageBps: String(o.slippageBps), swapMode: 'ExactIn' });
  try {
    const r = await call<JupQuote>(`/quote?${q}`);
    return r.routePlan?.length && r.inputMint === o.input && r.outputMint === o.output ? r : null;
  } catch (e) { if (e instanceof Refused) return null; throw e; }
}

export interface Swap { ixs: TransactionInstruction[]; tables: PublicKey[]; units: number }
export async function jupSwap(quote: JupQuote, user: PublicKey): Promise<Swap> {
  const r = await call<{ setupInstructions?: RawIx[]; swapInstruction: RawIx; cleanupInstruction?: RawIx | null; addressLookupTableAddresses?: string[]; computeUnitLimit?: number }>('/swap-instructions', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ quoteResponse: quote, userPublicKey: user.toBase58(), wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true }),
  });
  const ixs = [...(r.setupInstructions ?? []), r.swapInstruction, ...(r.cleanupInstruction ? [r.cleanupInstruction] : [])].map(toIx);
  checkSwap(ixs, user, BigInt(quote.inAmount));
  return { ixs, tables: (r.addressLookupTableAddresses ?? []).map((a) => new PublicKey(a)), units: Math.min(1_000_000, Math.max(200_000, r.computeUnitLimit ?? 400_000)) };
}
const toIx = (x: RawIx) => new TransactionInstruction({ programId: new PublicKey(x.programId), keys: x.accounts.map((a) => ({ pubkey: new PublicKey(a.pubkey), isSigner: a.isSigner, isWritable: a.isWritable })), data: Buffer.from(x.data, 'base64') });

/** Only Jupiter itself, token accounts of this wallet, and wrapping the agreed SOL into this wallet's own account. Anything else is refused. */
export function checkSwap(ixs: TransactionInstruction[], user: PublicKey, amount: bigint) {
  const no = (why: string): never => { throw new Error(`The swap was refused: ${why}.`); };
  const wsol = getAssociatedTokenAddressSync(NATIVE_MINT, user, true);
  let swaps = 0;
  for (const ix of ixs) {
    if (ix.keys.some((k) => k.isSigner && !k.pubkey.equals(user))) no('it wants another signature');
    const p = ix.programId.toBase58(), d = ix.data;
    if (p === JUP) { swaps++; continue; }
    if (p === BUDGET) continue;
    if (p === ATA) {
      if (d.length > 1 || (d.length === 1 && d[0] > 1) || !ix.keys[2]?.pubkey.equals(user)) no('it opens an account for somebody else');
      continue;
    }
    if (p === SYSTEM) {
      if (d.length !== 12 || d.readUInt32LE(0) !== 2 || !ix.keys[0]?.pubkey.equals(user) || !ix.keys[1]?.pubkey.equals(wsol) || d.readBigUInt64LE(4) > amount) no('it sends SOL elsewhere');
      continue;
    }
    if (ix.programId.equals(TOKEN_PROGRAM_ID) || ix.programId.equals(TOKEN_2022_PROGRAM_ID)) {
      if (d[0] === 17 && ix.keys[0]?.pubkey.equals(wsol)) continue; // sync the wrapped balance
      if (d[0] === 9 && ix.keys[0]?.pubkey.equals(wsol) && ix.keys[1]?.pubkey.equals(user)) continue; // unwrap
      no('it moves tokens elsewhere');
    }
    no('it uses an unknown program');
  }
  if (swaps !== 1) no('it is not a single swap');
}
