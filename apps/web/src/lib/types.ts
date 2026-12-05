/** Contract between the data layer (src/lib, src/db, src/app/api) and the UI (src/app pages, src/components, src/viz). */

import type { ChainId } from './chains';

export interface CoinSummary {
  chain: ChainId;
  mint: string; name: string; symbol: string; description: string;
  imageUrl: string;            // https gateway URL, or a local dev URL
  metadataUri: string;
  creator: string;
  platform: boolean;           // created by a wallet of the platform
  planckAddress: string;       // empty when the coin has no quantum signature
  digest: string;              // 64 hex chars, drives the spectral signature. Only a drawing seed without a planckAddress
  signature: string;           // create transaction
  createdAt: string;           // ISO
  twitter: string | null;
  sealed: boolean;             // dev buy went into a Hohlraum
  sealedAmount: string | null; // raw token units (6 decimals)
  vaultPda: string | null;
  market: MarketState | null;  // null when it could not be read
  pair: Pair | null;           // what the coin is paired with; null = the native coin of its chain
  spark: number[];             // market cap over the last 24 hours, oldest first
  change24h: number | null;    // 0.12 = up 12 %
  volume24h: number;           // native coin of the chain
}
export interface Pair { mint: string; symbol: string; name: string; image: string }
/** Something a coin can be paired with. */
export interface QuotePair extends Pair { decimals: number; kind: 'sol' | 'stock' | 'crypto' | 'coin'; priceUsd: number | null }
/** One trade on the bonding curve. amount and cap (market cap at that price) are in the native coin of the chain. */
export interface Trade { signature: string; at: string; side: 'buy' | 'sell'; trader: string; amount: number; tokens: number; cap: number }
export interface MarketState {
  marketCap: number; marketCapUsd: number | null; price: number; // native coin of the chain
  quoteMint: string;           // what the curve trades in
  progress: number | null;     // 0..1 of the bonding curve; null = this launchpad has no curve
  graduated: boolean;
}
export type CoinSort = 'trending' | 'newest' | 'marketcap' | 'graduating' | 'graduated';

export interface SiteStats { emitted24h: number; emittedTotal: number; sealedTotal: number; signedTotal: number }
/** One recent trade, with enough of its coin to show it. */
export interface PulseTrade { signature: string; mint: string; chain: ChainId; name: string; symbol: string; imageUrl: string; digest: string; side: 'buy' | 'sell'; amount: number; at: string }
/** What is going on right now: totals, and the newest trades on any coin. */
export interface Pulse { stats: SiteStats; volumeUsd: number | null; trades: PulseTrade[] }

/** One printed line of a measurement. */
export interface MeasureStep {
  id: string; label: string;
  status: 'pending' | 'running' | 'ok' | 'fail' | 'skip' | 'inconclusive';
  detail?: string; data?: string; // data: long hex, shown truncated and copyable
}

export interface VaultAsset {
  kind: 'sol' | 'spl' | 'token-2022';
  mint: string;                // '' for SOL
  symbol: string; name: string; amount: string /* raw */; decimals: number;
}
export interface VaultState {
  index: number; vaultId: string; pda: string;
  status: 'unopened' | 'active' | 'tombstone';
  next: string | null;         // next vaultId hex for a tombstone
  assets: VaultAsset[];
}

export interface EmitForm {
  chain: ChainId;
  name: string; symbol: string; description: string; twitter: string;
  image: File | null; firstBuy: string; seal: boolean;
  quoteMint: string;           // Solana only, wrapped SOL by default
  taxBps: number;              // Flap and Pons only: a tax on trades that goes to the creator
}
export type EmitStage =
  | 'idle' | 'uploading' | 'signing' | 'pinning' | 'registering' | 'building' | 'wallet' | 'swapping' | 'sending' | 'sealing' | 'confirming' | 'done' | 'failed';
export interface EmitProgress { stage: EmitStage; message: string; fraction?: number; mint?: string; signature?: string; error?: string }

export type WithdrawStage = 'idle' | 'guard' | 'signing' | 'wallet' | 'init' | 'chunk1' | 'chunk2' | 'chunk3' | 'withdraw' | 'done' | 'failed';
export interface WithdrawProgress { stage: WithdrawStage; message: string; chain?: number; signature?: string; error?: string }
