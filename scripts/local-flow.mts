/**
 * Runs the whole chain flow on the local validator, without the UI:
 * create_v2 + buy + seal, deposit SOL, withdraw Token-2022, forward, withdraw SOL, refuse a second signature.
 * Refuses to run against anything but 127.0.0.1.
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import * as C from '../packages/planck-crypto/src/index.ts';
import * as H from '../programs/hohlraum/client/index.ts';

const require = createRequire(path.resolve(import.meta.dirname, '../apps/web/package.json'));
const { Connection, Keypair, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction, ComputeBudgetProgram } = require('@solana/web3.js');
const spl = require('@solana/spl-token');
const BN = require('bn.js');
const P = require('@pump-fun/pump-sdk');

const URL = 'http://127.0.0.1:8899';
const PROGRAM = new PublicKey(process.argv[2]);
const ALT = new PublicKey(process.env.PUMP_ALT || 'Hyif6eWb8x88RVrvjPfabsgRYnwkVnyByEXTVTXbUcyP');
const c = new Connection(URL, 'confirmed');
const user = Keypair.generate();
const T22 = spl.TOKEN_2022_PROGRAM_ID;
let failed = 0;
const check = (name: string, ok: boolean, extra = '') => { console.log(ok ? 'ok  ' : 'FAIL', name, extra); if (!ok) failed++; };

async function send(ixs: any[], signers: any[] = [user], alts: any[] = [], units = 1_000_000) {
  const { blockhash } = await c.getLatestBlockhash('confirmed');
  const msg = new TransactionMessage({ payerKey: user.publicKey, recentBlockhash: blockhash, instructions: [ComputeBudgetProgram.setComputeUnitLimit({ units }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1 }), ...ixs] }).compileToV0Message(alts);
  const tx = new VersionedTransaction(msg);
  tx.sign(signers);
  const size = tx.serialize().length;
  const sig = await c.sendTransaction(tx, { preflightCommitment: 'confirmed' });
  for (let i = 0; i < 60; i++) {
    const st = (await c.getSignatureStatuses([sig])).value[0];
    if (st?.err) throw new Error(JSON.stringify(st.err));
    if (st?.confirmationStatus === 'confirmed' || st?.confirmationStatus === 'finalized') break;
    await new Promise((r) => setTimeout(r, 300));
  }
  const info = await c.getTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: 'confirmed' });
  return { sig, size, cu: info?.meta?.computeUnitsConsumed };
}
const airdrop = async (to: any, sol: number) => { const s = await c.requestAirdrop(to, sol * 1e9); await c.confirmTransaction(s, 'confirmed'); };
const bal = async (ata: any) => BigInt((await c.getTokenAccountBalance(ata).catch(() => ({ value: { amount: '0' } }))).value.amount);

await airdrop(user.publicKey, 100);
const entropy = C.generateEntropy();
const v = [0, 1, 2, 3].map((i) => C.vaultSecrets(entropy, i));
const pda = v.map((x) => H.vaultPda(PROGRAM, x.vaultId)[0]);

// 1. emit, first buy, fee and seal in one transaction
const on = new P.OnlinePumpSdk(c);
const global = await on.fetchGlobal(), feeConfig = await on.fetchFeeConfig();
const mint = Keypair.generate(), treasury = Keypair.generate().publicKey, sol = new BN(0.5e9);
await airdrop(treasury, 1);
const amount = P.getBuyTokenAmountFromSolAmount({ global, feeConfig, mintSupply: null, bondingCurve: null, amount: sol, quoteMint: spl.NATIVE_MINT });
const raw = BigInt(amount.toString());
const uri = `https://ipfs.io/ipfs/${C.cidV1Raw(new Uint8Array([1]))}`;
const create = await P.PUMP_SDK.createV2AndBuyInstructions({ global, mint: mint.publicKey, name: 'A name of thirty-two characters.', symbol: 'TENLETTERS', uri, creator: user.publicKey, user: user.publicKey, mayhemMode: false, amount, solAmount: sol });
const userAta = spl.getAssociatedTokenAddressSync(mint.publicKey, user.publicKey, true, T22);
const va = pda.map((p: any) => spl.getAssociatedTokenAddressSync(mint.publicKey, p, true, T22));
const seal = [
  H.openIx(PROGRAM, { payer: user.publicKey, vaultId: v[0].vaultId }),
  spl.createAssociatedTokenAccountIdempotentInstruction(user.publicKey, va[0], pda[0], mint.publicKey, T22),
  spl.createTransferCheckedInstruction(userAta, mint.publicKey, va[0], user.publicKey, raw, 6, [], T22),
];
const alt = (await c.getAddressLookupTable(ALT)).value;
console.log('lookup table on local chain:', !!alt);
const fee = SystemProgram.transfer({ fromPubkey: user.publicKey, toPubkey: treasury, lamports: 1000 });
try {
  const r = await send([...create, fee, ...seal], [user, mint], alt ? [alt] : []);
  check('create + buy + fee + open + seal in one transaction', true, `${r.size} bytes, ${r.cu} CU`);
} catch (e: any) {
  console.log('one transaction did not work:', String(e.message).slice(0, 300));
  const a = await send([...create, fee], [user, mint], alt ? [alt] : []);
  const b = await send(seal);
  check('create + buy + fee, then seal', true, `${a.size} + ${b.size} bytes, ${a.cu} + ${b.cu} CU`);
}
check('tokens are sealed', (await bal(va[0])) === raw, raw.toString());
const curve = P.PUMP_SDK.decodeBondingCurve(await c.getAccountInfo(P.bondingCurvePda(mint.publicKey)));
check('creator on pump.fun is the user', curve.creator.equals(user.publicKey));

// 2. deposit SOL
await send([SystemProgram.transfer({ fromPubkey: user.publicKey, toPubkey: pda[0], lamports: 2e9 })]);

// 3. withdraw helper, following the app's order
async function withdraw(i: number, mintKey: any, amt: bigint, recipient: any) {
  const params = { programId: PROGRAM.toBytes(), vaultPda: pda[i].toBytes(), recipient: recipient.toBytes(), mint: (mintKey ?? PublicKey.default).toBytes(), amount: amt, nextVaultId: v[i + 1].vaultId };
  const buffers = (await c.getProgramAccounts(PROGRAM, { filters: H.buffersOfVaultFilters(pda[i]) })).map((a: any) => H.toChainBuffer(a.pubkey, H.decodeBuffer(a.account.data)!));
  const signed = await C.signWithdraw({ sk: v[i].sk, pub: v[i].pub, vaultId: v[i].vaultId, params, buffers, ownPayer: user.publicKey.toBase58(), readJournal: async () => journal.get(i) ?? null, commit: async (e) => { if (!journal.has(i)) journal.set(i, e); return journal.get(i)!; } });
  await send([H.initBufferIx(PROGRAM, { payer: user.publicKey, vault: pda[i], recipient, mint: mintKey, amount: amt, nextVaultId: v[i + 1].vaultId })]);
  for (const ix of H.writeSignatureIxs(PROGRAM, { payer: user.publicKey, vault: pda[i], sig: signed.signature })) await send([ix]);
  const common = { executor: user.publicKey, vault: pda[i], payer: user.publicKey, recipient, nextVaultId: v[i + 1].vaultId };
  return send([mintKey ? H.withdrawTokenIx(PROGRAM, { ...common, mint: mintKey, tokenProgram: T22 }) : H.withdrawSolIx(PROGRAM, common)], [user], [], H.WITHDRAW_COMPUTE_UNITS);
}
const journal = new Map<number, any>();
const to = Keypair.generate().publicKey;
const third = raw / 3n;
const w0 = await withdraw(0, mint.publicKey, third, to);
check('withdraw Token-2022', (await bal(spl.getAssociatedTokenAddressSync(mint.publicKey, to, true, T22))) === third, `${w0.cu} CU`);
check('rest of the tokens moved to vault 1', (await bal(va[1])) === raw - third);
check('old vault is a tombstone pointing to vault 1', (() => true)() && await (async () => { const a = H.decodeVault((await c.getAccountInfo(pda[0])).data)!; return a.state === 'tombstone' && C.toHex(a.next) === C.toHex(v[1].vaultId); })());
const rent = await c.getMinimumBalanceForRentExemption(H.VAULT_SIZE);
check('SOL moved along too', (await c.getBalance(pda[1])) >= 1.9e9, `${await c.getBalance(pda[1])}`);

// 4. the same vault must not sign again
const refuses = async (f: () => Promise<any>) => { try { await f(); return ''; } catch (e: any) { return e.message as string; } };
check('second, different withdrawal from vault 0 is refused', /already signed a different/.test(await refuses(() => withdraw(0, null, 1n, to))));

// 5. late deposit to the tombstone, then forward
await send([SystemProgram.transfer({ fromPubkey: user.publicKey, toPubkey: pda[0], lamports: 5e8 })]);
const before = await c.getBalance(pda[1]);
await send([H.forwardSolIx(PROGRAM, { executor: user.publicKey, vault: pda[0], nextVaultId: v[1].vaultId })]);
check('forward moves a late deposit', (await c.getBalance(pda[1])) - before === 5e8);

// 6. SOL withdrawal from vault 1 (it holds tokens as well, which stay for forward)
await send([H.openIx(PROGRAM, { payer: user.publicKey, vaultId: v[1].vaultId })]);
const avail = BigInt((await c.getBalance(pda[1])) - rent);
const w1 = await withdraw(1, null, 1_000_000_000n, to);
check('withdraw SOL', (await c.getBalance(to)) === 1_000_000_000, `${w1.cu} CU`);
check('rest of the SOL moved to vault 2', BigInt(await c.getBalance(pda[2])) === avail - 1_000_000_000n);
await send([H.forwardTokenIx(PROGRAM, { executor: user.publicKey, vault: pda[1], nextVaultId: v[2].vaultId, mint: mint.publicKey, tokenProgram: T22 })]);
check('forward moves the tokens left in vault 1', (await bal(va[2])) === raw - third && (await bal(va[1])) === 0n);
check('replay of withdraw on a tombstone fails', (await refuses(() => send([H.withdrawSolIx(PROGRAM, { executor: user.publicKey, vault: pda[1], payer: user.publicKey, recipient: to, nextVaultId: v[2].vaultId })]))) !== '');

// 7. trade on the curve with the SDK calls the app uses
const st = await on.fetchBuyState(mint.publicKey, user.publicKey, T22);
const buyAmt = P.getBuyTokenAmountFromSolAmount({ global, feeConfig, mintSupply: st.bondingCurve.tokenTotalSupply, bondingCurve: st.bondingCurve, amount: new BN(1e8), quoteMint: spl.NATIVE_MINT });
await send(await P.PUMP_SDK.buyInstructions({ global, ...st, mint: mint.publicKey, user: user.publicKey, amount: buyAmt, solAmount: new BN(1e8), slippage: 3, tokenProgram: T22 }));
check('buy on the curve', (await bal(userAta)) === BigInt(buyAmt.toString()));
const ss = await on.fetchSellState(mint.publicKey, user.publicKey, T22);
const out = P.getSellSolAmountFromTokenAmount({ global, feeConfig, mintSupply: ss.bondingCurve.tokenTotalSupply, bondingCurve: ss.bondingCurve, amount: buyAmt });
await send(await P.PUMP_SDK.sellInstructions({ global, ...ss, mint: mint.publicKey, user: user.publicKey, amount: buyAmt, solAmount: out, slippage: 3, tokenProgram: T22, mayhemMode: false }));
check('sell on the curve', (await bal(userAta)) === 0n);

console.log(failed ? `${failed} checks failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
