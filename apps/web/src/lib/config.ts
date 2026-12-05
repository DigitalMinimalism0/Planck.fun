/** Public settings, safe in the browser. */
const local = process.env.NEXT_PUBLIC_PLANCK_LOCAL === '1';

export const publicConfig = {
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL || 'https://planck.fun',
  programId: process.env.NEXT_PUBLIC_HOHLRAUM_PROGRAM_ID || '',
  treasury: process.env.NEXT_PUBLIC_TREASURY || '',
  audited: process.env.NEXT_PUBLIC_AUDITED === 'true',
  platformFeeSol: Number(process.env.NEXT_PUBLIC_PLATFORM_FEE_SOL || '0') || 0,
  cluster: (process.env.NEXT_PUBLIC_CLUSTER || 'mainnet-beta') as 'mainnet-beta' | 'devnet' | 'localnet',
  rpcUrl: process.env.NEXT_PUBLIC_RPC_URL || '',
  /**
   * Table used to shrink the create transaction. Entries of a lookup table can only be appended, never changed,
   * so an outsider cannot redirect funds through it. If it disappears the app falls back to two transactions.
   */
  pumpAlt: process.env.NEXT_PUBLIC_PUMP_ALT || 'Hyif6eWb8x88RVrvjPfabsgRYnwkVnyByEXTVTXbUcyP',
  /** Gateways tried in order. Without a Pinata gateway, this site's own copy comes first. */
  gateways: [
    ...(local || !process.env.NEXT_PUBLIC_PINATA_GATEWAY ? ['/api/ipfs'] : [normalizeGateway(process.env.NEXT_PUBLIC_PINATA_GATEWAY), '/api/ipfs']),
    'https://gateway.pinata.cloud/ipfs', 'https://ipfs.filebase.io/ipfs', 'https://4everland.io/ipfs', // ipfs.io and dweb.link no longer serve plain files
  ],
  get gateway() { return this.gateways[0]; },
  local,
};

function normalizeGateway(g: string) {
  let u = g.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//.test(u)) u = `https://${u}`;
  return u.endsWith('/ipfs') ? u : `${u}/ipfs`;
}

/** Every pump.fun coin these wallets create is listed as a platform coin, wherever it was launched. */
export const PLATFORM_WALLETS = ['8RACdZYan15ngtKzE1FxeidbUQ3pCLnhCuN4tKEisdfL'];
export const isPlatformWallet = (wallet: string) => PLATFORM_WALLETS.includes(wallet);

const CID = /^(?:bafk|bafy|Qm)[A-Za-z0-9]{40,70}$/;
/** Pulls a CID out of ipfs://…, a gateway URL, or a bare CID. Anything else returns null. */
export function cidOf(uri: string): string | null {
  const m = uri.match(/^ipfs:\/\/([^/?#]+)$/) ?? uri.match(/\/ipfs\/([^/?#]+)$/) ?? uri.match(/^([A-Za-z0-9]+)$/);
  return m && CID.test(m[1]) ? m[1] : null;
}
export function ipfsUrl(uri: string): string {
  const cid = cidOf(uri);
  return cid ? `${publicConfig.gateway}/${cid}` : '';
}
