'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { PublicKey, SystemProgram, type TransactionInstruction } from '@solana/web3.js';
import {
  createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, createTransferCheckedWithTransferHookInstruction, getAssociatedTokenAddressSync, getTokenMetadata,
  TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID, unpackMint,
} from '@solana/spl-token';
import { signWithdraw, SigningRefused, toHex, vaultSecrets, withdrawDigest, wotsVerify, type ChainBuffer } from '@planck/crypto';
import {
  BUFFER_SIZE, buffersOfVaultFilters, decodeBuffer, decodeVault, forwardSolIx, forwardTokenIx, initBufferIx, openIx, SIG_SIZE, SKIP_DELAY, skipIx, toChainBuffer, VAULT_SIZE, vaultPda,
  WITHDRAW_COMPUTE_UNITS, withdrawSolIx, withdrawTokenIx, writeSignatureIxs,
} from '@planck/hohlraum-client';
import { publicConfig } from '../config';
import type { VaultAsset, VaultState, WithdrawProgress, WithdrawStage } from '../types';
import { conn } from './connection';
import { commitJournal, readJournal } from './idb';
import { usePlanckKey, usePlanckSecrets } from './planck-key';
import { budget, buildTx, priorityFee, readable, sendAndConfirm } from './tx';
import { scanVaults, type ScannedVault } from './vault-scan';
import { rawOf } from './units';

const IDLE: WithdrawProgress = { stage: 'idle', message: '' };
const ZERO = PublicKey.default;
export interface PendingWithdrawal { recipient: string; mint: string; amount: string }

export function useVault() {
  const { publicKey, signAllTransactions, signTransaction } = useWallet();
  const { status } = usePlanckKey();
  const secrets = usePlanckSecrets();
  const [current, setCurrent] = useState<VaultState | null>(null);
  const [chain, setChain] = useState<VaultState[]>([]);
  const [walletAssets, setWalletAssets] = useState<VaultAsset[]>([]);
  const [pendingWithdrawal, setPending] = useState<PendingWithdrawal | null>(null);
  const [skippableAt, setSkippableAt] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, set] = useState<WithdrawProgress>(IDLE);
  const busy = useRef(false);
  const wallet = publicKey?.toBase58() ?? null;

  const refresh = useCallback(async () => {
    const s = secrets();
    if (!s || !publicConfig.programId) { setCurrent(null); setChain([]); setPending(null); return; }
    setLoading(true); setError(null);
    try {
      const c = conn(), programId = new PublicKey(publicConfig.programId);
      const rent = await c.getMinimumBalanceForRentExemption(VAULT_SIZE);
      const scan = await scanVaults(c, programId, s.entropy);
      // The newest tombstones are checked for leftovers. Older ones are listed without balances.
      const states = await Promise.all(scan.chain.map(async (v, i) => toState(v, scan.chain.length - i <= 9 ? await assetsOf(v, rent) : [])));
      setChain(states); setCurrent(states[states.length - 1]);
      setPending(await findPending(scan.current, wallet));
      setSkippableAt((await completeBuffer(scan.current.pda, programId))?.skippableAt ?? null);
      if (wallet) setWalletAssets(await tokenAssets(new PublicKey(wallet)));
    } catch (e) { setError(readable(e)); } finally { setLoading(false); }
  }, [secrets, wallet]);

  useEffect(() => {
    if (status === 'unlocked') void refresh();
    else { setCurrent(null); setChain([]); setPending(null); }
  }, [status, refresh]);

  const need = () => {
    const s = secrets();
    if (!s) throw new Error('Unlock your Planck key first.');
    if (!publicKey || !signAllTransactions || !signTransaction) throw new Error('Connect a wallet first.');
    if (!publicConfig.programId) throw new Error('The Hohlraum program is not configured on this site.');
    return { s, publicKey, signAllTransactions, signTransaction, programId: new PublicKey(publicConfig.programId), c: conn() };
  };
  const sendOne = async (ixs: TransactionInstruction[], units = 150_000) => {
    const { c, publicKey, signTransaction } = need();
    try {
      const [bh, fee] = await Promise.all([c.getLatestBlockhash('confirmed'), priorityFee(c, [publicKey])]);
      const tx = buildTx(publicKey, bh.blockhash, [...budget(units, fee), ...ixs]);
      if (!tx) throw new Error('The transaction is too large.');
      const sig = await sendAndConfirm(c, await signTransaction(tx), bh.lastValidBlockHeight);
      void refresh();
      return sig;
    } catch (e) { throw new Error(readable(e)); }
  };

  const open = async () => {
    const { s, publicKey, programId, c } = need();
    const { current: v } = await scanVaults(c, programId, s.entropy);
    if (v.status === 'active') throw new Error('The vault is already open.');
    return sendOne([openIx(programId, { payer: publicKey, vaultId: v.secrets.vaultId })]);
  };

  const depositSol = async (sol: string) => {
    const { s, publicKey, programId, c } = need();
    const lamports = rawOf(sol, 9);
    if (!lamports) throw new Error('Enter an amount in SOL.');
    const { current: v } = await scanVaults(c, programId, s.entropy);
    const ixs = v.status === 'unopened' ? [openIx(programId, { payer: publicKey, vaultId: v.secrets.vaultId })] : [];
    return sendOne([...ixs, SystemProgram.transfer({ fromPubkey: publicKey, toPubkey: v.pda, lamports })]);
  };

  const depositToken = async ({ mint, amount }: { mint: string; amount: string }) => {
    const { s, publicKey, programId, c } = need();
    const m = new PublicKey(mint), { program, decimals } = await mintInfo(m);
    const raw = rawOf(amount, decimals);
    if (!raw) throw new Error('Enter an amount.');
    const { current: v } = await scanVaults(c, programId, s.entropy);
    const to = getAssociatedTokenAddressSync(m, v.pda, true, program);
    return sendOne([
      ...(v.status === 'unopened' ? [openIx(programId, { payer: publicKey, vaultId: v.secrets.vaultId })] : []),
      createAssociatedTokenAccountIdempotentInstruction(publicKey, to, v.pda, m, program),
      createTransferCheckedInstruction(getAssociatedTokenAddressSync(m, publicKey, true, program), m, to, publicKey, raw, decimals, [], program),
    ], 200_000);
  };

  /** The whole withdrawal, also used to resume: the signature is deterministic, so repeating it is safe. */
  const run = async (p: { mint: PublicKey | null; amount: bigint; recipient: PublicKey }) => {
    const { s, publicKey, signAllTransactions, programId, c } = need();
    if (busy.current) throw new Error('A withdrawal is already running.');
    busy.current = true;
    const step = (stage: WithdrawStage, message: string, extra: Partial<WithdrawProgress> = {}) => set({ stage, message, ...extra });
    try {
      step('guard', 'Checking that this vault has signed nothing else.');
      const { current: v } = await scanVaults(c, programId, s.entropy);
      const next = vaultSecrets(s.entropy, v.secrets.index + 1);
      const tokenProgram = p.mint ? (await mintInfo(p.mint)).program : null;
      if (p.recipient.equals(v.pda)) throw new Error('A vault cannot pay itself.');
      await checkFunds(v, p);
      await rehearse(v.pda, p, publicKey);
      const buffers = await buffersOf(v.pda, programId);
      const vaultHex = toHex(v.secrets.vaultId);
      const mintBytes = (p.mint ?? ZERO).toBytes();

      const signed = await signWithdraw({
        sk: v.secrets.sk, pub: v.secrets.pub, vaultId: v.secrets.vaultId, buffers, ownPayer: publicKey.toBase58(),
        params: {
          programId: programId.toBytes(), vaultPda: v.pda.toBytes(), recipient: p.recipient.toBytes(),
          mint: mintBytes, amount: p.amount, nextVaultId: next.vaultId,
        },
        readJournal: () => readJournal(vaultHex),
        commit: commitJournal,
        onProgress: async ({ chain }) => {
          step('signing', 'Walking the hash chains. Measuring…', { chain });
          await new Promise((r) => setTimeout(r, 12));
        },
      });

      const own = buffers.find((b) => b.payer === publicKey.toBase58()) ?? null;
      const buffer = signed.decision.kind === 'resume' ? own : null;
      const price = await priorityFee(c, [v.pda]);
      const bh = await c.getLatestBlockhash('confirmed');
      const mk = (units: number, ixs: TransactionInstruction[]) => {
        const t = buildTx(publicKey, bh.blockhash, [...budget(units, price), ...ixs]);
        if (!t) throw new Error('The transaction is too large.');
        return t;
      };
      const plan: { stage: WithdrawStage; message: string; tx: ReturnType<typeof mk> }[] = [];
      if (!buffer) {
        plan.push({
          stage: 'init', message: 'Opening the buffer.', tx: mk(120_000, [
            ...(v.status === 'unopened' ? [openIx(programId, { payer: publicKey, vaultId: v.secrets.vaultId })] : []),
            initBufferIx(programId, { payer: publicKey, vault: v.pda, recipient: p.recipient, mint: p.mint, amount: p.amount, nextVaultId: next.vaultId }),
          ]),
        });
      }
      const from = buffer?.written ?? 0;
      const chunks = from < SIG_SIZE ? writeSignatureIxs(programId, { payer: publicKey, vault: v.pda, sig: signed.signature, from }) : [];
      chunks.forEach((ix, i) => {
        const part = 4 - chunks.length + i;
        plan.push({ stage: `chunk${part}` as WithdrawStage, message: `Writing the signature, part ${part} of 3.`, tx: mk(60_000, [ix]) });
      });
      const common = { executor: publicKey, vault: v.pda, payer: publicKey, recipient: p.recipient, nextVaultId: next.vaultId };
      plan.push({
        stage: 'withdraw', message: 'The chain is measuring the signature.',
        tx: mk(WITHDRAW_COMPUTE_UNITS, [p.mint ? withdrawTokenIx(programId, { ...common, mint: p.mint, tokenProgram: tokenProgram! }) : withdrawSolIx(programId, common)]),
      });

      step('wallet', 'Approve once in your wallet. Nothing leaves before that.');
      const txs = await signAllTransactions(plan.map((x) => x.tx));
      let last = '';
      for (let i = 0; i < plan.length; i++) {
        step(plan[i].stage, plan[i].message);
        last = await sendAndConfirm(c, txs[i], bh.lastValidBlockHeight);
        if (plan[i].stage === 'init') {
          // Another device may have signed meanwhile. Look again before any signature bytes are published.
          const again = await buffersOf(v.pda, programId);
          const clash = again.some((b) => b.payer !== publicKey.toBase58() && b.written > 0
            && toHex(b.sig.slice(0, 32)) === toHex(v.secrets.pub)
            && (b.amount !== p.amount || toHex(b.recipient) !== toHex(p.recipient.toBytes()) || toHex(b.mint) !== toHex(mintBytes) || toHex(b.next) !== toHex(next.vaultId)));
          if (clash) throw new Error('Another device has started a different withdrawal from this vault. Complete that one.');
        }
      }
      step('done', 'Observed.', { signature: last });
      setPending(null);
      void refresh();
      return last;
    } catch (e) {
      const refused = e instanceof SigningRefused;
      const msg = refused ? 'This vault has an unfinished withdrawal. Complete it first.' : readable(e);
      if (refused) {
        const d = e.decision.pending;
        setPending({ recipient: d.recipient, mint: d.mint === ZERO.toBase58() ? '' : d.mint, amount: d.amount });
      }
      set((x) => ({ ...x, stage: 'failed', message: 'The measurement collapsed.', error: msg }));
      void refresh();
      throw new Error(msg);
    } finally { busy.current = false; }
  };

  const withdraw = async ({ mint, amount, recipient }: { mint: string; amount: string; recipient: string }) => {
    let to: PublicKey;
    try { to = new PublicKey(recipient.trim()); } catch { throw new Error('The recipient is not a Solana address.'); }
    const m = mint ? new PublicKey(mint) : null;
    const raw = rawOf(amount, m ? (await mintInfo(m)).decimals : 9);
    if (raw === null || raw <= 0n) throw new Error('Enter an amount.');
    return run({ mint: m, amount: raw, recipient: to });
  };
  const resume = async () => {
    if (!pendingWithdrawal) throw new Error('There is nothing to resume.');
    const p = pendingWithdrawal;
    return run({ mint: p.mint ? new PublicKey(p.mint) : null, amount: BigInt(p.amount), recipient: new PublicKey(p.recipient) });
  };
  /** Way out for a signed payment that can never succeed. Nothing is paid, and everything moves to the next vault. */
  const skip = async () => {
    const { s, publicKey, programId, c } = need();
    const { current: v } = await scanVaults(c, programId, s.entropy);
    const b = await completeBuffer(v.pda, programId);
    if (!b) throw new Error('The signature is not complete on chain, so there is nothing to skip.');
    if (b.skippableAt > Date.now()) throw new Error(`It can be skipped from ${new Date(b.skippableAt).toLocaleString('en-GB')}.`);
    return sendOne([skipIx(programId, { executor: publicKey, vault: v.pda, payer: b.payer, nextVaultId: b.next })], WITHDRAW_COMPUTE_UNITS);
  };
  const forward = async (index: number, mint?: string) => {
    const { s, publicKey, programId } = need();
    const v = vaultSecrets(s.entropy, index), next = vaultSecrets(s.entropy, index + 1);
    const vault = vaultPda(programId, v.vaultId)[0];
    if (!mint) return sendOne([forwardSolIx(programId, { executor: publicKey, vault, nextVaultId: next.vaultId })]);
    const m = new PublicKey(mint), { program } = await mintInfo(m);
    return sendOne([forwardTokenIx(programId, { executor: publicKey, vault, nextVaultId: next.vaultId, mint: m, tokenProgram: program })], 250_000);
  };

  return {
    current, chain, loading, error, refresh: () => { void refresh(); }, pendingWithdrawal, skippableAt, walletAssets,
    open, depositSol, depositToken, withdraw, resume, skip, forward, progress, resetProgress: () => set(IDLE),
  };
}

// ------------------------------------------------------------------ chain reads

const mints = new Map<string, { program: PublicKey; decimals: number; symbol: string; name: string }>();
async function mintInfo(mint: PublicKey) {
  const k = mint.toBase58();
  const hit = mints.get(k);
  if (hit) return hit;
  const info = await conn().getAccountInfo(mint);
  if (!info || !(info.owner.equals(TOKEN_PROGRAM_ID) || info.owner.equals(TOKEN_2022_PROGRAM_ID))) throw new Error('This is not a token.');
  const m = unpackMint(mint, info, info.owner);
  const md = info.owner.equals(TOKEN_2022_PROGRAM_ID) ? await getTokenMetadata(conn(), mint, 'confirmed', info.owner).catch(() => null) : null;
  const v = { program: info.owner, decimals: m.decimals, symbol: md?.symbol ?? `${k.slice(0, 4)}…`, name: md?.name ?? k };
  mints.set(k, v);
  return v;
}

async function tokenAssets(owner: PublicKey): Promise<VaultAsset[]> {
  const out: VaultAsset[] = [];
  for (const programId of [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID]) {
    const r = await conn().getTokenAccountsByOwner(owner, { programId }, 'confirmed');
    for (const { account } of r.value) {
      const mint = new PublicKey(account.data.subarray(0, 32)), amount = account.data.readBigUInt64LE(64);
      if (amount === 0n) continue;
      const i = await mintInfo(mint).catch(() => null);
      if (i) out.push({ kind: programId.equals(TOKEN_PROGRAM_ID) ? 'spl' : 'token-2022', mint: mint.toBase58(), amount: amount.toString(), decimals: i.decimals, symbol: i.symbol, name: i.name });
    }
  }
  return out;
}

async function assetsOf(v: ScannedVault, rent: number): Promise<VaultAsset[]> {
  const sol = Math.max(0, v.lamports - rent);
  const tokens = await tokenAssets(v.pda);
  const showSol = sol > 0 || v.status !== 'tombstone';
  return [...(showSol ? [{ kind: 'sol' as const, mint: '', symbol: 'SOL', name: 'Solana', amount: String(sol), decimals: 9 }] : []), ...tokens];
}

const toState = (v: ScannedVault, assets: VaultAsset[]): VaultState => ({
  index: v.secrets.index, vaultId: toHex(v.secrets.vaultId), pda: v.pda.toBase58(), status: v.status,
  next: v.account?.state === 'tombstone' ? toHex(v.account.next) : null, assets,
});

async function buffersOf(vault: PublicKey, programId: PublicKey): Promise<ChainBuffer[]> {
  const r = await conn().getProgramAccounts(programId, { commitment: 'confirmed', filters: buffersOfVaultFilters(vault) });
  return r.flatMap(({ pubkey, account }) => {
    const b = account.data.length === BUFFER_SIZE ? decodeBuffer(account.data) : null;
    return b ? [toChainBuffer(pubkey, b)] : [];
  });
}

/** The complete, valid signature of a vault, if one is on chain. The oldest counts for the delay. */
async function completeBuffer(vault: PublicKey, programId: PublicKey) {
  const r = await conn().getProgramAccounts(programId, { commitment: 'confirmed', filters: buffersOfVaultFilters(vault) });
  const info = await conn().getAccountInfo(vault, 'confirmed');
  const account = info?.owner.equals(programId) ? decodeVault(info.data) : null;
  if (!account || account.state !== 'active') return null;
  return r.flatMap(({ account: a }) => {
    const b = decodeBuffer(a.data);
    if (!b || b.written !== SIG_SIZE) return [];
    const digest = withdrawDigest({ programId: programId.toBytes(), vaultPda: vault.toBytes(), recipient: b.recipient.toBytes(), mint: (b.mint ?? ZERO).toBytes(), amount: b.amount, nextVaultId: b.next });
    return wotsVerify(b.sig, digest, account.vaultId) ? [{ payer: b.payer, next: b.next, skippableAt: (Number(b.completedAt) + SKIP_DELAY) * 1000 }] : [];
  }).sort((a, b) => a.skippableAt - b.skippableAt)[0] ?? null;
}

/** Checked before signing: a vault signs once, so it must not sign something the chain will refuse. */
async function checkFunds(v: ScannedVault, p: { mint: PublicKey | null; amount: bigint; recipient: PublicKey }) {
  const c = conn();
  if (!p.mint) {
    const [rent, small, to] = await Promise.all([c.getMinimumBalanceForRentExemption(VAULT_SIZE), c.getMinimumBalanceForRentExemption(0), c.getAccountInfo(p.recipient)]);
    if (BigInt(Math.max(0, v.lamports - rent)) < p.amount) throw new Error('The vault does not hold that much SOL.');
    if ((to?.lamports ?? 0) + Number(p.amount) < small) throw new Error('The recipient account would be below the network minimum. Send at least 0.0009 SOL.');
    if (to?.executable) throw new Error('The recipient is a program. Use a wallet address.');
    return;
  }
  const { program } = await mintInfo(p.mint);
  const bal = await c.getTokenAccountBalance(getAssociatedTokenAddressSync(p.mint, v.pda, true, program)).catch(() => null);
  if (!bal || BigInt(bal.value.amount) < p.amount) throw new Error('The vault does not hold that many tokens.');
}

/**
 * Dry run of the payment, with signature checks off so that the vault can pose as a signer. A vault signs once, so a token
 * that refuses to move (frozen, paused, hostile hook) has to be noticed before it uses up the signature.
 */
async function rehearse(vault: PublicKey, p: { mint: PublicKey | null; amount: bigint; recipient: PublicKey }, payer: PublicKey) {
  if (!p.mint) return;
  const c = conn(), { program, decimals } = await mintInfo(p.mint);
  const to = getAssociatedTokenAddressSync(p.mint, p.recipient, true, program), from = getAssociatedTokenAddressSync(p.mint, vault, true, program);
  const { blockhash } = await c.getLatestBlockhash('confirmed');
  const tx = buildTx(payer, blockhash, [
    createAssociatedTokenAccountIdempotentInstruction(payer, to, p.recipient, p.mint, program),
    await createTransferCheckedWithTransferHookInstruction(c, from, p.mint, to, vault, p.amount, decimals, [], 'confirmed', program),
  ]);
  if (!tx) return;
  const sim = await c.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true, commitment: 'confirmed' });
  if (!sim.value.err) return;
  const text = JSON.stringify(sim.value.err);
  if (/Insufficient|AccountNotFound/i.test(text)) throw new Error('The wallet does not hold enough SOL for the fees.');
  throw new Error('This token refuses to move in a dry run. Nothing was signed, so the vault is untouched. Withdraw something else instead.');
}

/** What to offer for resuming. Chain data can be written by anyone, so the UI shows the recipient and asks before it continues. */
async function findPending(v: ScannedVault, wallet: string | null): Promise<PendingWithdrawal | null> {
  const j = await readJournal(toHex(v.secrets.vaultId)).catch(() => null);
  if (j) return { recipient: j.recipient, mint: j.mint === ZERO.toBase58() ? '' : j.mint, amount: j.amount };
  if (v.status === 'unopened') return null;
  const programId = new PublicKey(publicConfig.programId);
  const complete = await completeBuffer(v.pda, programId);
  const rank = (b: ChainBuffer) => (complete && b.payer === complete.payer.toBase58() ? 2 : b.payer === wallet ? 1 : 0);
  const mine = (await buffersOf(v.pda, programId))
    .filter((b) => b.written >= 64 && toHex(b.sig.slice(0, 32)) === toHex(v.secrets.pub))
    .sort((a, b) => rank(b) - rank(a) || b.written - a.written)[0];
  if (!mine) return null;
  const mint = new PublicKey(mine.mint);
  return { recipient: new PublicKey(mine.recipient).toBase58(), mint: mint.equals(ZERO) ? '' : mint.toBase58(), amount: mine.amount.toString() };
}
