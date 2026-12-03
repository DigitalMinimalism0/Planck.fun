'use client';
import { useCallback, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { Keypair, PublicKey, SystemProgram, type TransactionInstruction, type VersionedTransaction } from '@solana/web3.js';
import {
  createAssociatedTokenAccountIdempotentInstruction, createTransferCheckedInstruction, getAssociatedTokenAddressSync, NATIVE_MINT, TOKEN_2022_PROGRAM_ID,
} from '@solana/spl-token';
import { emitDigest, toHex } from '@planck/crypto';
import { openIx, vaultPda } from '@planck/hohlraum-client';
import { publicConfig } from '../config';
import type { EmitForm, EmitProgress } from '../types';
import { post, retry } from './api';
import { conn } from './connection';
import { usePlanckSecrets } from './planck-key';
import { useRegistration } from './registration';
import { budget, buildTx, loadAlt, priorityFee, readable, sendAndConfirm } from './tx';
import { currentVault } from './vault-scan';
import { planckWorker } from './worker';
import { lamportsOf } from './units';

const IDLE: EmitProgress = { stage: 'idle', message: '' };
const DECIMALS = 6;

export function useEmit() {
  const { publicKey, signAllTransactions } = useWallet();
  const secrets = usePlanckSecrets();
  const reg = useRegistration();
  const [progress, set] = useState<EmitProgress>(IDLE);

  const quote = useCallback(async (devBuySol: string) => {
    const sol = lamportsOf(devBuySol);
    if (!sol) return null;
    const { tokens } = await quoteFirstBuy(sol);
    return { tokens: tokens.toString() };
  }, []);

  const emit = useCallback(async (form: EmitForm): Promise<{ mint: string } | null> => {
    let stage: EmitProgress = IDLE;
    const step = (p: EmitProgress) => { stage = p; set(p); };
    try {
      const s = secrets();
      if (!s) throw new Error('Unlock your Planck key first.');
      if (!publicKey || !signAllTransactions) throw new Error('Connect a wallet first.');
      if (!form.image) throw new Error('Choose an image.');
      const devBuy = lamportsOf(form.devBuySol);
      if (devBuy === null) throw new Error('The dev buy is not a plain number of SOL.');
      const seal = form.seal && devBuy > 0n;
      if (seal && !publicConfig.programId) throw new Error('The Hohlraum program is not configured on this site.');
      const name = form.name.trim(), symbol = form.symbol.trim();

      step({ stage: 'uploading', message: 'Pinning the image to IPFS.' });
      const fd = new FormData();
      fd.append('image', form.image);
      const up = await post<{ cid: string; image: string }>('/api/emit/image', fd);

      step({ stage: 'registering', message: 'Checking the registration of your Planck key.' });
      const { cid: registration, memoIx } = await reg.prepare(s, publicKey);

      const mint = Keypair.generate();
      const digest = emitDigest({ creator: publicKey.toBytes(), mint: mint.publicKey.toBytes(), name, symbol, image: up.image });
      step({ stage: 'signing', message: 'Signing with SLH-DSA. Measuring…', fraction: 0 });
      const sig = await planckWorker().slhSign(digest, s.slh.secretKey, (p) => {
        if (p.stage === 'slh-sign') step({ stage: 'signing', message: 'Signing with SLH-DSA. Measuring…', fraction: p.fraction });
      });

      step({ stage: 'pinning', message: 'Pinning the proof to IPFS.' });
      const prep = await post<{ metadataUri: string; platformFeeLamports: number; treasury: string | null }>('/api/emit/prepare', {
        mint: mint.publicKey.toBase58(), creator: publicKey.toBase58(), name, symbol, description: form.description.trim(), twitter: form.twitter.trim(),
        imageCid: up.cid, registration, slhPk: toHex(s.slh.publicKey), sig: toHex(sig),
      });
      // The page announced this fee. A server that asks for more, or for another address, gets refused.
      if (prep.platformFeeLamports !== Math.round(publicConfig.platformFeeSol * 1e9)) throw new Error('The platform fee changed. Reload the page.');
      if (prep.platformFeeLamports > 0 && prep.treasury !== publicConfig.treasury) throw new Error('The treasury address does not match this page.');

      step({ stage: 'building', message: 'Building the transaction.' });
      const c = conn();
      const base = { mint: mint.publicKey, name, symbol, uri: prep.metadataUri, creator: publicKey, user: publicKey, mayhemMode: false };
      const { PUMP_SDK, PUMP_PROGRAM_ID } = await import('@pump-fun/pump-sdk');
      const createIxs: TransactionInstruction[] = [await PUMP_SDK.createV2Instruction(base)];
      const buyIxs: TransactionInstruction[] = [];
      let tokens = 0n;
      if (devBuy > 0n) {
        const q = await quoteFirstBuy(devBuy);
        tokens = q.tokens;
        const all = await PUMP_SDK.createV2AndBuyInstructions({ ...base, global: q.global, amount: q.amount, solAmount: q.solAmount });
        buyIxs.push(...all.slice(1));
      }
      const feeIxs = prep.platformFeeLamports > 0
        ? [SystemProgram.transfer({ fromPubkey: publicKey, toPubkey: new PublicKey(prep.treasury!), lamports: prep.platformFeeLamports })] : [];

      const sealIxs: TransactionInstruction[] = [];
      let vaultId: string | undefined;
      if (seal) {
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

      const [bh, price, alts] = await Promise.all([
        c.getLatestBlockhash('confirmed'), priorityFee(c, [PUMP_PROGRAM_ID]), loadAlt(c, publicConfig.pumpAlt ? new PublicKey(publicConfig.pumpAlt) : null),
      ]);
      const mk = (units: number, ixs: TransactionInstruction[]) => buildTx(publicKey, bh.blockhash, [...budget(units, price), ...ixs], alts);
      // Best layout that fits: everything together, then the seal apart, then create apart from buy.
      const layouts: [number, TransactionInstruction[]][][] = [
        [[500_000, [...createIxs, ...buyIxs, ...feeIxs, ...sealIxs]]],
        [[420_000, [...createIxs, ...buyIxs, ...feeIxs]], [200_000, sealIxs]],
        [[420_000, [...createIxs, ...buyIxs]], [220_000, [...feeIxs, ...sealIxs]]],
        [[300_000, [...createIxs, ...feeIxs]], [420_000, [...buyIxs, ...sealIxs]]],
        [[300_000, [...createIxs, ...feeIxs]], [300_000, buyIxs], [200_000, sealIxs]],
      ];
      let txs: VersionedTransaction[] | null = null;
      for (const l of layouts) {
        const built = l.filter(([, ix]) => ix.length).map(([u, ix]) => mk(u, ix));
        if (built.every(Boolean)) { txs = built as VersionedTransaction[]; break; }
      }
      if (!txs) throw new Error('The transaction is too large. Shorten the name or the ticker.');
      const memoTx = memoIx ? buildTx(publicKey, bh.blockhash, [...budget(60_000, price), memoIx])! : null;

      txs[0].sign([mint]); // mint key first, wallet second
      step({ stage: 'wallet', message: 'Approve in your wallet.' });
      const list = memoTx ? [memoTx, ...txs] : txs;
      const signed = await signAllTransactions(list);
      const creates = memoTx ? signed.slice(1) : signed;

      if (memoTx) {
        step({ stage: 'registering', message: 'Writing the registration to the chain.' });
        await sendAndConfirm(c, signed[0], bh.lastValidBlockHeight);
        reg.markRegistered(registration);
      }
      const mintText = mint.publicKey.toBase58();
      step({ stage: 'sending', message: 'Emitting.', mint: mintText });
      const signature = await sendAndConfirm(c, creates[0], bh.lastValidBlockHeight);
      let last: string | undefined, lateError: string | undefined;
      const rest = creates.slice(1);
      for (let i = 0; i < rest.length; i++) {
        step({ stage: 'sealing', message: i === rest.length - 1 && seal ? 'Sealing the tokens in the Hohlraum.' : 'Buying.', mint: mintText, signature });
        try { last = await sendAndConfirm(c, rest[i], bh.lastValidBlockHeight); } catch (e) { lateError = readable(e); break; }
      }

      step({ stage: 'confirming', message: 'Waiting for the measurement.', mint: mintText, signature });
      await retry(() => post('/api/emit/confirm', { signature, sealSignature: last, vaultId: lateError ? undefined : vaultId }), 8, 3000);
      step({
        stage: 'done', mint: mintText, signature,
        message: lateError ? `Observed. The coin exists, but a later step failed: ${lateError} Tokens that were bought are in your wallet.` : 'Observed.',
      });
      return { mint: mintText };
    } catch (e) {
      set({ ...stage, stage: 'failed', message: 'The measurement collapsed.', error: readable(e) });
      return null;
    }
  }, [publicKey, signAllTransactions, secrets, reg]);

  return { progress, emit, quote, reset: useCallback(() => set(IDLE), []) };
}

async function quoteFirstBuy(lamports: bigint) {
  const [{ OnlinePumpSdk, getBuyTokenAmountFromSolAmount }, { default: BN }] = await Promise.all([import('@pump-fun/pump-sdk'), import('bn.js')]);
  const on = new OnlinePumpSdk(conn());
  const [global, feeConfig] = await Promise.all([on.fetchGlobal(), on.fetchFeeConfig()]);
  const solAmount = new BN(lamports.toString());
  const amount = getBuyTokenAmountFromSolAmount({ global, feeConfig, mintSupply: null, bondingCurve: null, amount: solAmount, quoteMint: NATIVE_MINT });
  return { global, amount, solAmount, tokens: BigInt(amount.toString()) };
}
