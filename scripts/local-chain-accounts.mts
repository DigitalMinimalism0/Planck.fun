/**
 * Lists the mainnet programs and accounts a local validator has to copy so that pump.fun create_v2, buy and sell work.
 * Only reads public data. Output: one "program <id>" or "account <id>" per line.
 */
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(path.resolve(import.meta.dirname, '../apps/web/package.json'));
const { Connection, Keypair, PublicKey } = require('@solana/web3.js');
const { NATIVE_MINT, TOKEN_2022_PROGRAM_ID } = require('@solana/spl-token');
const BN = require('bn.js');
const P = require('@pump-fun/pump-sdk');

const c = new Connection(process.env.RPC_URL || process.env.SOLANA_RPC_URL, 'confirmed');
const on = new P.OnlinePumpSdk(c);
const global = await on.fetchGlobal(), feeConfig = await on.fetchFeeConfig();
const programs = new Set<string>([P.PUMP_PROGRAM_ID, P.PUMP_FEE_PROGRAM_ID, P.PUMP_AMM_PROGRAM_ID, P.MAYHEM_PROGRAM_ID].map((k: any) => k.toBase58()));
const accounts = new Set<string>();
const solAmount = new BN(1e8);
const amount = P.getBuyTokenAmountFromSolAmount({ global, feeConfig, mintSupply: null, bondingCurve: null, amount: solAmount, quoteMint: NATIVE_MINT });
// Fee recipients are picked at random by the SDK, so build many times and collect every account.
for (let i = 0; i < 60; i++) {
  const mint = Keypair.generate().publicKey, user = Keypair.generate().publicKey;
  const curve = { ...P.newBondingCurve(global), creator: user };
  const ixs = [
    ...(await P.PUMP_SDK.createV2AndBuyInstructions({ global, mint, name: 'n', symbol: 's', uri: 'u', creator: user, user, mayhemMode: false, amount, solAmount })),
    ...(await P.PUMP_SDK.sellInstructions({ global, bondingCurveAccountInfo: { data: Buffer.alloc(P.BONDING_CURVE_NEW_SIZE) }, bondingCurve: curve, mint, user, amount: new BN(1), solAmount: new BN(1), slippage: 1, tokenProgram: TOKEN_2022_PROGRAM_ID, mayhemMode: false })),
  ];
  for (const ix of ixs) { accounts.add(ix.programId.toBase58()); for (const k of ix.keys) accounts.add(k.pubkey.toBase58()); }
}
for (const k of [P.GLOBAL_PDA, P.PUMP_FEE_CONFIG_PDA, P.GLOBAL_VOLUME_ACCUMULATOR_PDA, P.AMM_GLOBAL_PDA]) accounts.add(k.toBase58());
for (const k of [...global.feeRecipients, global.feeRecipient, ...global.reservedFeeRecipients, global.reservedFeeRecipient, ...global.buybackFeeRecipients]) accounts.add(k.toBase58());
if (process.env.PUMP_ALT) accounts.add(process.env.PUMP_ALT);

const list = [...accounts];
const infos: any[] = [];
for (let i = 0; i < list.length; i += 100) infos.push(...(await c.getMultipleAccountsInfo(list.slice(i, i + 100).map((k) => new PublicKey(k)))));
list.forEach((k, i) => {
  const info = infos[i];
  if (!info || k.startsWith('11111111') || k.startsWith('Sysvar')) return;
  if (info.executable) { if (!/^(Token|AToken|ComputeBudget)/.test(k)) programs.add(k); return; }
  console.log('account', k);
});
for (const p of programs) console.log('program', p);
