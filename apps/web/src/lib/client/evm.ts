'use client';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createPublicClient, custom, defineChain, fallback, http, numberToHex, type Address, type Hex } from 'viem';
import { CHAINS, type EvmChain } from '../chains';
import type { Call, Reader } from '../evm/common';

/**
 * Wallets for BNB Chain and Robinhood Chain. Wallets announce themselves (EIP-6963); an older one is found as
 * window.ethereum. The wallet approves and sends. Everything that is only read goes through this site's own server.
 */
interface Provider { request(a: { method: string; params?: unknown[] }): Promise<any>; on?(e: string, f: (x: any) => void): void; removeListener?(e: string, f: (x: any) => void): void }
export interface EvmWallet { id: string; name: string; icon: string; provider: Provider }
interface State { wallets: EvmWallet[]; active: EvmWallet | null; address: Address | null; connecting: boolean; error: string | null }

const KEY = 'planck:evm', EMPTY: State = { wallets: [], active: null, address: null, connecting: false, error: null };
let state: State = EMPTY, started = false;
const subs = new Set<() => void>();
const set = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
const saved = { get: () => { try { return localStorage.getItem(KEY); } catch { return null; } }, set: (v: string | null) => { try { if (v) localStorage.setItem(KEY, v); else localStorage.removeItem(KEY); } catch { /* private mode */ } } };

const onAccounts = (a: unknown) => { const x = Array.isArray(a) ? a[0] : null; if (x) set({ address: String(x).toLowerCase() as Address }); else drop(); };
function use(w: EvmWallet, address: string) {
  state.active?.provider.removeListener?.('accountsChanged', onAccounts);
  w.provider.on?.('accountsChanged', onAccounts);
  saved.set(w.id);
  set({ active: w, address: address.toLowerCase() as Address, connecting: false, error: null });
}
function drop() {
  state.active?.provider.removeListener?.('accountsChanged', onAccounts);
  saved.set(null);
  set({ active: null, address: null, connecting: false });
}
function add(w: EvmWallet) {
  if (state.wallets.some((x) => x.id === w.id)) return;
  set({ wallets: [...state.wallets, w] });
  // a wallet that was connected last time, if it still agrees
  if (!state.active && saved.get() === w.id) void w.provider.request({ method: 'eth_accounts' }).then((a) => { if (a?.[0] && !state.active) use(w, a[0]); }).catch(() => {});
}
function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.addEventListener('eip6963:announceProvider', (e) => {
    const d = (e as CustomEvent).detail;
    if (d?.info?.rdns && d.provider) add({ id: String(d.info.rdns), name: String(d.info.name ?? 'Wallet').slice(0, 30), icon: /^data:image\//.test(d.info.icon ?? '') ? d.info.icon : '', provider: d.provider });
  });
  window.dispatchEvent(new Event('eip6963:requestProvider'));
  setTimeout(() => { const p = (window as any).ethereum as Provider | undefined; if (p && !state.wallets.length) add({ id: 'injected', name: 'Browser wallet', icon: '', provider: p }); }, 600);
}

export async function connectEvm(w: EvmWallet) {
  set({ connecting: true, error: null });
  try { const a = await w.provider.request({ method: 'eth_requestAccounts' }); if (!a?.[0]) throw new Error('The wallet shared no account.'); use(w, a[0]); } catch (e) { set({ connecting: false, error: readableEvm(e) }); }
}

export function useEvmWallet() {
  useEffect(start, []);
  const s = useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state, () => EMPTY);
  return useMemo(() => ({ ...s, connect: connectEvm, disconnect: drop }), [s]);
}

const clients = new Map<EvmChain, Reader>();
export function reader(chain: EvmChain): Reader {
  let c = clients.get(chain);
  if (!c) {
    const i = CHAINS[chain];
    let id = 0;
    c = createPublicClient({
      chain: defineChain({ id: i.evm, name: i.name, nativeCurrency: { name: i.coinName, symbol: i.coin, decimals: 18 }, rpcUrls: { default: { http: [] } } }),
      pollingInterval: 1500,
      transport: custom({
        async request({ method, params }) {
          const r = await fetch(`/api/evm/${chain}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
          const j = await r.json().catch(() => null);
          if (!j || typeof j.error === 'string') throw new Error(j?.error ?? `The server answered ${r.status}.`);
          if (j.error) throw Object.assign(new Error(String(j.error.message ?? 'The network did not answer.')), { code: j.error.code, data: j.error.data });
          return j.result;
        },
      }, { retryCount: 1 }),
    }) as Reader;
    clients.set(chain, c);
  }
  return c;
}

/** Public nodes, asked straight from the browser. For checks that should not depend on this site. */
export const direct = (chain: EvmChain): Reader => createPublicClient({ transport: fallback(CHAINS[chain].rpcs.map((u) => http(u, { timeout: 8000, retryCount: 0 }))) }) as Reader;

/** The wallet has to be on the chain of the coin. It is asked to switch, and to add the chain if it does not know it. */
export async function onChain(chain: EvmChain): Promise<{ provider: Provider; address: Address }> {
  const { active, address } = state;
  if (!active || !address) throw new Error('Connect a wallet first.');
  const i = CHAINS[chain], id = numberToHex(i.evm), p = active.provider, now = async () => Number(await p.request({ method: 'eth_chainId' }));
  if ((await now()) !== i.evm) {
    const addChain = () => p.request({ method: 'wallet_addEthereumChain', params: [{ chainId: id, chainName: i.name, nativeCurrency: { name: i.coinName, symbol: i.coin, decimals: 18 }, rpcUrls: i.rpcs, blockExplorerUrls: [i.explorer] }] });
    try { await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: id }] }); } catch (e) {
      const c = (e as any)?.code ?? (e as any)?.data?.originalError?.code;
      if (c === 4001) throw new Error(`Switch your wallet to ${i.name} to go on.`);
      await addChain();
    }
    if ((await now()) !== i.evm) throw new Error(`Switch your wallet to ${i.name} to go on.`);
  }
  return { provider: p, address };
}

/** Checks the call, adds room to the gas, lets the wallet send it, and waits until it is in a block. */
export async function send(chain: EvmChain, call: Call, sent?: (hash: Hex) => void): Promise<Hex> {
  const { provider, address } = await onChain(chain), c = reader(chain);
  const gas = ((await c.estimateGas({ account: address, to: call.to, data: call.data, value: call.value })) * 13n) / 10n;
  const hash = (await provider.request({ method: 'eth_sendTransaction', params: [{ from: address, to: call.to, data: call.data, value: numberToHex(call.value), gas: numberToHex(gas) }] })) as Hex;
  sent?.(hash);
  for (let i = 0; i < 120; i++) {
    const r = await c.getTransactionReceipt({ hash }).catch(() => null);
    if (r) { if (r.status !== 'success') throw new Error('The transaction failed on chain. Only the network fee was spent.'); return hash; }
    await new Promise((x) => setTimeout(x, 1500));
  }
  throw new Error('The transaction is still waiting. Look at it in your wallet before you try again.');
}

export async function signTyped(chain: EvmChain, o: { domain: Record<string, unknown>; types: Record<string, readonly { name: string; type: string }[]>; primaryType: string; message: Record<string, unknown> }): Promise<Hex> {
  const { provider, address } = await onChain(chain), d = o.domain;
  const EIP712Domain = [['name', 'string'], ['version', 'string'], ['chainId', 'uint256'], ['verifyingContract', 'address']].filter(([n]) => d[n] !== undefined).map(([name, type]) => ({ name, type }));
  const data = JSON.stringify({ ...o, types: { EIP712Domain, ...o.types } }, (_, v) => (typeof v === 'bigint' ? v.toString() : v));
  return provider.request({ method: 'eth_signTypedData_v4', params: [address, data] });
}

/** Plain words for what went wrong. */
export function readableEvm(e: unknown): string {
  const x = e as any, all = [x?.shortMessage, x?.message, x?.details, x?.cause?.shortMessage, x?.cause?.message, x?.data?.message].filter(Boolean).join(' ') || String(e);
  const name = x?.cause?.data?.errorName ?? x?.walk?.((y: any) => y?.data?.errorName)?.data?.errorName ?? '';
  if (x?.code === 4001 || /user rejected|rejected the request|denied|cancel/i.test(all)) return 'Declined in the wallet.';
  if (x?.code === -32002 || /already pending/i.test(all)) return 'Your wallet already shows a request. Open it to answer.';
  if (/insufficient funds|exceeds the balance|exceeds balance|gas required exceeds/i.test(all)) return 'The wallet does not hold enough for this, network fee included.';
  if (/SlippageTooHigh|V4TooLittleReceived|too little received|0x8b063d73/i.test(all + name)) return 'The price moved too far. Try again.';
  if (/VanityAddress|MetaAlreadyUsed/.test(all + name)) return 'This launch was already used. Press Launch again.';
  if (/BlacklistedNameOrSymbol/.test(all + name)) return 'Flap does not allow this name or ticker.';
  if (/RateLimitExceeded|NoQuotaForCreator/.test(all + name)) return 'Flap limits how fast one wallet may launch. Try again later.';
  if (/ProtocolDisabled|PermissionlessCreateDisabled|TradeDisabled|NotWhitelisted/.test(all + name)) return 'The launchpad is paused right now. Try again later.';
  if (/LaunchEconomicsMismatch|LaunchFeeNotPaid/.test(all + name)) return 'The launch terms changed a moment ago. Try again.';
  if (/fetch|network|timeout|timed out/i.test(all) && !/revert/i.test(all)) return 'The network did not answer. Try again.';
  if (/revert/i.test(all)) return 'The network would refuse this transaction, so it was not sent. Try again.';
  const first = String(x?.shortMessage ?? x?.message ?? e).split('\n')[0];
  return first.length > 200 ? `${first.slice(0, 200)}…` : first;
}

export function useNativeBalance(chain: EvmChain | null, address: string | null) {
  const [v, setV] = useState<bigint | null>(null);
  const load = useCallback(async () => { if (!chain || !address) { setV(null); return; } try { setV(await reader(chain).getBalance({ address: address as Address })); } catch { setV(null); } }, [chain, address]);
  useEffect(() => { void load(); }, [load]);
  return { balance: v, reload: load };
}
