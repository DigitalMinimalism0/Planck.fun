'use client';
import { useCallback, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { PublicKey, SystemProgram, type AddressLookupTableAccount, type TransactionInstruction, type VersionedTransaction } from '@solana/web3.js';
import {
  createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync, NATIVE_MINT, TOKEN_2022_PROGRAM_ID,
} from '@solana/spl-token';
import { toHex } from '@planck/crypto';
import { openIx, vaultPda } from '@planck/hohlraum-client';
import { publicConfig } from '../config';
import { WSOL } from '../shared/pump';
import type { EmitForm, EmitProgress } from '../types';
import { post, retry } from './api';
import { conn } from './connection';
import { jupQuote, jupSwap, type Swap } from './jupiter';
import { usePlanckSecrets } from './planck-key';
import type { Signed } from './presign';
import { budget, buildTx, loadAlt, priorityFee, readable, sendAndConfirm } from './tx';
import { currentVault } from './vault-scan';
import { lamportsOf } from './units';

const IDLE: EmitProgress = { stage: 'idle', message: '' };
const DECIMALS = 6;
const SWAP_BPS = 100; // the first buy of a coin that is not paired with SOL starts with a swap
const NO_MARKET = 'There is no market to swap SOL into this pair. Launch without a first buy.';

/** `signed` waits for the signature that was started while the form was filled in. */
export function useEmit(signed: () => Promise<Signed>) {
  const { publicKey, signAllTransactions } = useWallet();
  const secrets = usePlanckSecrets();
  const [progress, set] = useState<EmitProgress>(IDLE);

  const quote = useCallback(async (firstBuy: string, quoteMint: string) => {
    const sol = lamportsOf(firstBuy);
    if (!sol) return null;
    if (quoteMint === WSOL) return { tokens: (await quoteFirstBuy(sol, null)).tokens.toString() };
    const q = await jupQuote({ input: WSOL, output: quoteMint, amount: sol, slippageBps: SWAP_BPS });
    if (!q) throw new Error(NO_MARKET);
    return { tokens: (await quoteFirstBuy(BigInt(q.otherAmountThreshold), new PublicKey(quoteMint))).tokens.toString() };
  }, []);

  const emit = useCallback(async (form: EmitForm): Promise<{ mint: string } | null> => {
    let stage: EmitProgress = IDLE;
    const step = (p: EmitProgress) => { stage = p; set(p); };
    try {
      if (!publicKey || !signAllTransactions) throw new Error('Connect a wallet first.');
      if (!form.image) throw new Error('Choose an image.');
      const devBuy = lamportsOf(form.firstBuy);
      if (devBuy === null) throw new Error('The first buy is not a plain number of SOL.');
      const seal = form.seal && devBuy > 0n, s = secrets();
      if (seal && !publicConfig.programId) throw new Error('The vault program is not set up on this site.');
      if (seal && !s) throw new Error('Open your vault key to lock the first buy, or switch the lock off.');
      const name = form.name.trim(), symbol = form.symbol.trim();
      const pairMint = form.quoteMint === WSOL ? null : new PublicKey(form.quoteMint);

      // Say it now, before the wallet opens. If the balance cannot be read, the wallet will check it.
      const have = await conn().getBalance(publicKey).catch(() => null), need = devBuy + BigInt(Math.round(publicConfig.platformFeeSol * 1e9)) + 10_000_000n;
      if (have !== null && BigInt(have) < need) throw new Error(`You need about ${Number((Number(need) / 1e9).toFixed(3))} SOL, network fees included. This wallet has ${Number((have / 1e9).toFixed(3))} SOL.`);

      step({ stage: 'signing', message: 'Signing your coin.' });
      const sig = await signed(), mint = sig.mint, mintText = mint.publicKey.toBase58();

      step({ stage: 'pinning', message: 'Saving the metadata.', mint: mintText });
      const prep = await post<{ metadataUri: string; platformFeeLamports: number; treasury: string | null }>('/api/emit/prepare', {
        mint: mintText, creator: publicKey.toBase58(), name, symbol, description: form.description.trim(), twitter: form.twitter.trim(),
        imageCid: sig.imageCid, registration: sig.registration, slhPk: sig.slhPk, sig: sig.sig,
      });
      // The page announced this fee. A server that asks for more, or for another address, gets refused.
      if (prep.platformFeeLamports !== Math.round(publicConfig.platformFeeSol * 1e9)) throw new Error('The platform fee changed. Reload the page.');
      if (prep.platformFeeLamports > 0 && prep.treasury !== publicConfig.treasury) throw new Error('The treasury address does not match this page.');

      step({ stage: 'building', message: 'Building the transaction.', mint: mintText });
      const c = conn();
      const { PUMP_SDK, PUMP_PROGRAM_ID, OnlinePumpSdk } = await import('@pump-fun/pump-sdk');
      const base = { mint: mint.publicKey, name, symbol, uri: prep.metadataUri, creator: publicKey, user: publicKey, mayhemMode: false };
      const createIxs: TransactionInstruction[] = [], buyIxs: TransactionInstruction[] = [];
      let tokens = 0n, swap: Swap | null = null;
      if (!pairMint) {
        createIxs.push(await PUMP_SDK.createV2Instruction(base));
        if (devBuy > 0n) {
          const q = await quoteFirstBuy(devBuy, null);
          tokens = q.tokens;
          buyIxs.push(...(await PUMP_SDK.createV2AndBuyInstructions({ ...base, global: q.global, amount: q.amount, solAmount: q.quoteAmount })).slice(1));
        }
      } else {
        const r = await new OnlinePumpSdk(c).resolveQuoteMint(pairMint);
        const pair = { quoteMint: pairMint, quoteTokenProgram: r.quoteTokenProgram, pumpQuote: r.pumpQuote?.accounts };
        createIxs.push(await PUMP_SDK.createV2Instruction({ ...base, ...pair }));
        if (devBuy > 0n) {
          const jq = await jupQuote({ input: WSOL, output: form.quoteMint, amount: devBuy, slippageBps: SWAP_BPS });
          if (!jq) throw new Error(NO_MARKET);
          swap = await jupSwap(jq, publicKey);
          const q = await quoteFirstBuy(BigInt(jq.otherAmountThreshold), pairMint);
          tokens = q.tokens;
          buyIxs.push(...(await PUMP_SDK.createV2AndBuyV2Instructions({ ...base, ...pair, global: q.global, amount: q.amount, quoteAmount: q.quoteAmount, slippage: q.slippage })).slice(1));
        }
      }
      const feeIxs = prep.platformFeeLamports > 0
        ? [SystemProgram.transfer({ fromPubkey: publicKey, toPubkey: new PublicKey(prep.treasury!), lamports: prep.platformFeeLamports })] : [];

      const sealIxs: TransactionInstruction[] = [];
      let vaultId: string | undefined;
      if (seal && s) {
        const programId = new PublicKey(publicConfig.programId);
        const v = await currentVault(c, programId, s.entropy);
        vaultId = toHex(v.secrets.vaultId);
        const pda = vaultPda(programId, v.secrets.vaultId)[0];
        const from = getAssociatedTokenAddressSync(mint.publicKey, publicKey, true, TOKEN_2022_PROGRAM_ID);
        const to = getAssociatedTokenAddressSync(mint.publicKey, pda, true, TOKEN_2022_PROGRAM_ID);
        // Opening the vault makes it recognisable on chain, so /measure can see that the tokens are sealed.
        if (v.status === 'unopened') sealIxs.push(openIx(programId, { payer: publicKey, vaultId: v.secrets.vaultId }));
        sealIxs.push(
          createAssociatedTokenAccountIdempotentInstruction(publicKey, to, pda, mint.publicKey, TOKEN_2022_PROGRAM_ID),
          createTransferCheckedInstruction(from, mint.publicKey, to, publicKey, tokens, DECIMALS, [], TOKEN_2022_PROGRAM_ID),
        );
      }

      const [bh, price, alts, swapAlts] = await Promise.all([
        c.getLatestBlockhash('confirmed'), priorityFee(c, [PUMP_PROGRAM_ID]), loadAlt(c, publicConfig.pumpAlt ? new PublicKey(publicConfig.pumpAlt) : null),
        Promise.all((swap?.tables ?? []).map((t) => loadAlt(c, t))),
      ]);
      const tables: AddressLookupTableAccount[] = [...alts, ...swapAlts.flat()];
      const mk = (units: number, ixs: TransactionInstruction[]) => buildTx(publicKey, bh.blockhash, [...budget(units, price), ...ixs], tables);
      const k = pairMint ? 1.4 : 1; // another pair takes more work on chain
      const create = Math.round(300_000 * k), both = Math.round(430_000 * k), sw = swap?.units ?? 0, swapIxs = swap?.ixs ?? [];
      // Best layout that fits: everything together, then the swap apart, then the seal apart, then create apart from buy.
      const layouts: [number, TransactionInstruction[]][][] = [
        [[Math.min(1_400_000, sw + both + 120_000), [...swapIxs, ...createIxs, ...buyIxs, ...feeIxs, ...sealIxs]]],
        [[sw, swapIxs], [both + 100_000, [...createIxs, ...buyIxs, ...feeIxs, ...sealIxs]]],
        [[sw, swapIxs], [both, [...createIxs, ...buyIxs, ...feeIxs]], [200_000, sealIxs]],
        [[sw, swapIxs], [both, [...createIxs, ...buyIxs]], [220_000, [...feeIxs, ...sealIxs]]],
        [[sw, swapIxs], [create, [...createIxs, ...feeIxs]], [both, [...buyIxs, ...sealIxs]]],
        [[sw, swapIxs], [create, [...createIxs, ...feeIxs]], [create, buyIxs], [200_000, sealIxs]],
      ];
      let txs: VersionedTransaction[] | null = null, at = 0;
      for (const l of layouts) {
        const parts = l.filter(([, ix]) => ix.length), built = parts.map(([u, ix]) => mk(u, ix));
        if (built.every(Boolean)) { txs = built as VersionedTransaction[]; at = parts.findIndex(([, ix]) => ix.includes(createIxs[0])); break; }
      }
      if (!txs) throw new Error('The transaction is too large. Shorten the name or the ticker.');

      txs[at].sign([mint]); // mint key first, wallet second
      step({ stage: 'wallet', message: 'Approve in your wallet.', mint: mintText });
      const ready = await signAllTransactions(txs);

      for (let i = 0; i < at; i++) {
        step({ stage: 'swapping', message: 'Swapping SOL for your first buy.', mint: mintText });
        await sendAndConfirm(c, ready[i], bh.lastValidBlockHeight);
      }
      step({ stage: 'sending', message: 'Creating the coin.', mint: mintText });
      let signature: string;
      try { signature = await sendAndConfirm(c, ready[at], bh.lastValidBlockHeight); } catch (e) {
        throw at > 0 ? new Error(`${readable(e)} The swap had already happened, so the swapped tokens are in your wallet.`) : e;
      }
      let last: string | undefined, lateError: string | undefined;
      const rest = ready.slice(at + 1);
      for (let i = 0; i < rest.length; i++) {
        step({ stage: 'sealing', message: i === rest.length - 1 && seal ? 'Locking the tokens in your vault.' : 'Buying.', mint: mintText, signature });
        try { last = await sendAndConfirm(c, rest[i], bh.lastValidBlockHeight); } catch (e) { lateError = readable(e); break; }
      }

      step({ stage: 'confirming', message: 'Adding the coin to the board.', mint: mintText, signature });
      const listed = await retry(() => post('/api/emit/confirm', { signature, sealSignature: last, vaultId: lateError ? undefined : vaultId }), 8, 3000).then(() => true, () => false);
      step({
        stage: 'done', mint: mintText, signature,
        message: lateError ? `Your coin is live, but a later step failed: ${lateError} Anything that was bought is in your wallet.`
          : listed ? 'Your coin is live.' : 'Your coin is live on Solana. The board has not picked it up yet; that can take a minute.',
      });
      return { mint: mintText };
    } catch (e) {
      set({ ...stage, stage: 'failed', message: 'The launch stopped.', error: readable(e) });
      return null;
    }
  }, [publicKey, signAllTransactions, secrets, signed]);

  return { progress, emit, quote, reset: useCallback(() => set(IDLE), []) };
}

/** What a first buy of `amount` brings. null as pair = SOL. */
async function quoteFirstBuy(amount: bigint, pair: PublicKey | null) {
  const [{ OnlinePumpSdk, getBuyTokenAmountFromSolAmount }, { default: BN }] = await Promise.all([import('@pump-fun/pump-sdk'), import('bn.js')]);
  const on = new OnlinePumpSdk(conn());
  const [global, feeConfig] = await Promise.all([on.fetchGlobal(), on.fetchFeeConfig()]);
  if (!pair) {
    const quoteAmount = new BN(amount.toString());
    const out = getBuyTokenAmountFromSolAmount({ global, feeConfig, mintSupply: null, bondingCurve: null, amount: quoteAmount, quoteMint: NATIVE_MINT });
    return { global, amount: out, quoteAmount, slippage: 1, tokens: BigInt(out.toString()) };
  }
  const [r, quoteControl, quoteTransferFee] = await Promise.all([on.resolveQuoteMint(pair), on.fetchQuoteControl(), on.fetchQuoteTransferFee(pair)]);
  // Leave room below what the swap brought. A coin paired with another pump coin starts at that coin's live price, so it needs more.
  const slippage = r.pumpQuote ? 5 : 1;
  const quoteAmount = new BN(((amount * 1000n) / BigInt(1000 + slippage * 10)).toString());
  const out = getBuyTokenAmountFromSolAmount({ global, feeConfig, mintSupply: null, bondingCurve: null, amount: quoteAmount, quoteMint: pair, quoteControl, pumpQuote: r.pumpQuote?.curve, quoteTransferFee });
  return { global, amount: out, quoteAmount, slippage, tokens: BigInt(out.toString()) };
}
