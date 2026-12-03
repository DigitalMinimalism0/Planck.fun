'use client';
import { Connection } from '@solana/web3.js';
import { publicConfig } from '../config';

let c: Connection | undefined;
export const endpoint = () => publicConfig.rpcUrl || (typeof window === 'undefined' ? 'http://127.0.0.1/api/rpc' : `${window.location.origin}/api/rpc`);
export const conn = () => (c ??= new Connection(endpoint(), { commitment: 'confirmed', disableRetryOnRateLimit: false }));
