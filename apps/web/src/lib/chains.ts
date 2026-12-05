/** The chains a coin can live on. Each chain has one launchpad. Safe in the browser and on the server. */
export type ChainId = 'solana' | 'bsc' | 'robinhood';
export type EvmChain = Exclude<ChainId, 'solana'>;

export interface ChainInfo {
  id: ChainId;
  name: string;          // "BNB Chain"
  short: string;         // for small tags
  coin: string;          // native coin
  coinName: string;
  icon: string;          // the chain's own mark, as its owner publishes it
  pad: string;           // launchpad
  padUrl: string;
  evm: number;           // EVM chain id, 0 for Solana
  dex: string;           // DexScreener name
  explorer: string;
  rpcs: string[];        // public nodes, used when no own node answers
}

export const CHAINS: Record<ChainId, ChainInfo> = {
  solana: { id: 'solana', name: 'Solana', short: 'SOL', coin: 'SOL', coinName: 'Solana', icon: '/chains/solana.svg', pad: 'pump.fun', padUrl: 'https://pump.fun', evm: 0, dex: 'solana', explorer: 'https://solscan.io', rpcs: [] },
  bsc: {
    id: 'bsc', name: 'BNB Chain', short: 'BNB', coin: 'BNB', coinName: 'BNB', icon: '/chains/bnb.svg', pad: 'Flap', padUrl: 'https://flap.sh', evm: 56, dex: 'bsc', explorer: 'https://bscscan.com',
    rpcs: ['https://bsc-rpc.publicnode.com', 'https://bsc-dataseed.bnbchain.org', 'https://1rpc.io/bnb'],
  },
  robinhood: {
    id: 'robinhood', name: 'Robinhood Chain', short: 'RH', coin: 'ETH', coinName: 'Ether', icon: '/chains/robinhood.png', pad: 'Pons', padUrl: 'https://www.ponsfamily.com', evm: 4663, dex: 'robinhood', explorer: 'https://robinhoodchain.blockscout.com',
    rpcs: ['https://rpc.mainnet.chain.robinhood.com'],
  },
};
export const CHAIN_LIST = [CHAINS.solana, CHAINS.bsc, CHAINS.robinhood];
export const isChain = (s: unknown): s is ChainId => typeof s === 'string' && Object.hasOwn(CHAINS, s);
export const isEvmChain = (s: unknown): s is EvmChain => s === 'bsc' || s === 'robinhood';
export const chainOfEvm = (id: number): EvmChain | null => (id === 56 ? 'bsc' : id === 4663 ? 'robinhood' : null);

const EVM_ADDR = /^0x[0-9a-fA-F]{40}$/, SOL_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const isEvmAddress = (s: string) => EVM_ADDR.test(s);
export const isSolAddress = (s: string) => SOL_ADDR.test(s);
export const isEvmHash = (s: string) => /^0x[0-9a-f]{64}$/i.test(s);

/** Trades on EVM chains are kept as "<tx hash>:<log index>", because one transaction can hold several. */
export const txOf = (signature: string) => signature.split(':')[0];
export const explorerTx = (signature: string, chain: ChainId = 'solana') => `${CHAINS[chain].explorer}/tx/${txOf(signature)}`;
export const explorerAccount = (address: string, chain: ChainId = 'solana') => `${CHAINS[chain].explorer}/${chain === 'solana' ? 'account' : 'address'}/${address}`;
export const explorerToken = (address: string, chain: ChainId = 'solana') => `${CHAINS[chain].explorer}/token/${address}`;
export function padCoinUrl(mint: string, chain: ChainId) {
  return chain === 'bsc' ? `https://flap.sh/bnb/${mint}` : chain === 'robinhood' ? `https://www.ponsfamily.com/launchpad/${mint}` : `https://pump.fun/coin/${mint}`;
}
export const dexUrl = (mint: string, chain: ChainId) => `https://dexscreener.com/${CHAINS[chain].dex}/${mint}`;
