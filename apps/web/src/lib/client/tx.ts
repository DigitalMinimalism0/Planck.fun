'use client';
import {
  AddressLookupTableAccount, ComputeBudgetProgram, TransactionMessage, VersionedTransaction,
  type Connection, type PublicKey, type TransactionInstruction,
} from '@solana/web3.js';

export const MAX_TX = 1232;

export interface Built { tx: VersionedTransaction; lastValid: number }

/** null = does not fit in one transaction. */
export function buildTx(payer: PublicKey, blockhash: string, ixs: TransactionInstruction[], alts: AddressLookupTableAccount[] = []): VersionedTransaction | null {
  try {
    const tx = new VersionedTransaction(new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message(alts));
    return tx.serialize().length <= MAX_TX ? tx : null;
  } catch { return null; } // web3.js throws when the message overflows its buffer
}

export const budget = (units: number, microLamports: number) => [
  ComputeBudgetProgram.setComputeUnitLimit({ units }),
  ComputeBudgetProgram.setComputeUnitPrice({ microLamports }),
];

/** 75th percentile of recent fees, kept between sane bounds (a withdraw at the top bound costs about 0.0006 SOL). */
export async function priorityFee(c: Connection, accounts: PublicKey[]): Promise<number> {
  try {
    const f = (await c.getRecentPrioritizationFees({ lockedWritableAccounts: accounts.slice(0, 8) })).map((x) => x.prioritizationFee).sort((a, b) => a - b);
    return Math.min(1_000_000, Math.max(10_000, f[Math.floor(f.length * 0.75)] ?? 0));
  } catch { return 50_000; }
}

export class TxFailed extends Error { constructor(message: string, public signature?: string, public expired = false) { super(message); } }

/** Sends, keeps rebroadcasting, and resolves once confirmed. No websocket, so it works through the proxy. */
export async function sendAndConfirm(c: Connection, tx: VersionedTransaction, lastValid: number): Promise<string> {
  const raw = tx.serialize();
  let signature: string;
  try {
    signature = await c.sendRawTransaction(raw, { preflightCommitment: 'confirmed', maxRetries: 0 });
  } catch (e) { throw new TxFailed(readable(e)); }
  for (let i = 0; ; i++) {
    await new Promise((r) => setTimeout(r, 1200));
    const st = (await c.getSignatureStatuses([signature]).catch(() => null))?.value[0];
    if (st?.err) throw new TxFailed(readable(st.err), signature);
    if (st?.confirmationStatus === 'confirmed' || st?.confirmationStatus === 'finalized') return signature;
    if (i % 2 === 1) c.sendRawTransaction(raw, { skipPreflight: true, maxRetries: 0 }).catch(() => {});
    if (i % 4 === 3) {
      const h = await c.getBlockHeight('confirmed').catch(() => 0);
      if (h > lastValid) {
        const last = (await c.getSignatureStatuses([signature], { searchTransactionHistory: true }).catch(() => null))?.value[0];
        if (last && !last.err) return signature;
        throw new TxFailed('The transaction expired before it was included. Nothing was lost; try again.', signature, true);
      }
    }
  }
}

export function readable(e: unknown): string {
  const s = e instanceof Error ? e.message : typeof e === 'string' ? e : JSON.stringify(e);
  if (/insufficient (lamports|funds)|InsufficientFunds|0x1\b|debit an account but found no record/i.test(s)) return 'The wallet does not hold enough SOL for this.';
  if (/User rejected|rejected the request|denied/i.test(s)) return 'Declined in the wallet.';
  if (/TooMuchSolRequired|0x1772|slippage/i.test(s)) return 'The price moved too far. Try again.';
  if (/blockhash not found/i.test(s)) return 'The network is behind. Try again.';
  if (/exceeded CUs|Program failed to complete|ComputationalBudgetExceeded/i.test(s)) return 'The network ran out of room for this transaction. Nothing was changed; try again.';
  const short = s.replace(/^Simulation failed\.\s*Message:\s*/i, '').split(/\.?\s*Logs:/)[0].trim();
  if (short && short !== s) return readable(short);
  return s.length > 240 ? `${s.slice(0, 240)}…` : s;
}

const altCache = new Map<string, AddressLookupTableAccount | null>();
export async function loadAlt(c: Connection, key: PublicKey | null): Promise<AddressLookupTableAccount[]> {
  if (!key) return [];
  const k = key.toBase58();
  if (!altCache.has(k)) altCache.set(k, (await c.getAddressLookupTable(key).catch(() => null))?.value ?? null);
  const a = altCache.get(k);
  return a && a.isActive() ? [a] : [];
}
