/** Contract between the data layer (src/lib, src/db, src/app/api) and the UI (src/app pages, src/components, src/viz). */

export interface CoinSummary {
  mint: string; name: string; symbol: string; description: string;
  imageUrl: string;            // https gateway URL, or a local dev URL
  metadataUri: string;
  creator: string; planckAddress: string;
  digest: string;              // 64 hex chars, drives the spectral signature
  signature: string;           // create transaction
  createdAt: string;           // ISO
  twitter: string | null;
  sealed: boolean;             // dev buy went into a Hohlraum
  sealedAmount: string | null; // raw token units (6 decimals)
  vaultPda: string | null;
  market: MarketState | null;  // null when it could not be read
}
export interface MarketState {
  marketCapSol: number; marketCapUsd: number | null; priceSol: number;
  progress: number;            // 0..1 of the bonding curve
  graduated: boolean;
}
export type CoinSort = 'newest' | 'marketcap' | 'graduating';

export interface SiteStats { emitted24h: number; emittedTotal: number; sealedTotal: number }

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
  name: string; symbol: string; description: string; twitter: string;
  image: File | null; devBuySol: string; seal: boolean;
}
export type EmitStage =
  | 'idle' | 'uploading' | 'signing' | 'pinning' | 'registering' | 'building' | 'wallet' | 'sending' | 'sealing' | 'confirming' | 'done' | 'failed';
export interface EmitProgress { stage: EmitStage; message: string; fraction?: number; mint?: string; signature?: string; error?: string }

export type WithdrawStage = 'idle' | 'guard' | 'signing' | 'wallet' | 'init' | 'chunk1' | 'chunk2' | 'chunk3' | 'withdraw' | 'done' | 'failed';
export interface WithdrawProgress { stage: WithdrawStage; message: string; chain?: number; signature?: string; error?: string }
