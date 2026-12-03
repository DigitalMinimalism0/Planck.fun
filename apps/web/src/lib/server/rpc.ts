import 'server-only';
import { Connection } from '@solana/web3.js';
import { rpcUrl } from './env';

let c: Connection | undefined;
export const connection = () => (c ??= new Connection(rpcUrl(), { commitment: 'confirmed', disableRetryOnRateLimit: true }));
