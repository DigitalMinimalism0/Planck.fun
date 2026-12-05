/**
 * Launch, buy and sell on copies of BNB Chain and Robinhood Chain, with the code the site uses.
 *   anvil --fork-url <bsc rpc> --port 8556 --chain-id 56
 *   anvil --fork-url <robinhood rpc> --port 8557 --chain-id 4663
 *   pnpm exec tsx e2e/local/evm.mts
 */
import { createPublicClient, createWalletClient, http, parseEther, formatEther, maxUint256, toHex, hexToBytes, type Address, type Hex } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { anySalt, fromHex, generateEntropy, launchCommit, launchDigest, slhKeygen, slhSign } from '@planck/crypto';
import * as F from '../../src/lib/evm/flap';
import * as P from '../../src/lib/evm/pons';
import { erc20, flapPortal, permit2Abi, ponsEscrow, ponsToken, uniswap } from '../../src/lib/evm/abi';
import { quoteFirst } from '../../src/lib/evm/first';
import type { Call } from '../../src/lib/evm/common';

let failed = 0;
const ok = (name: string, yes: boolean, extra = '') => { console.log(`${yes ? 'ok  ' : 'FAIL'} ${name} ${extra}`); if (!yes) failed++; };
const commitOf = (chainId: number, factory: string, creator: string, name: string, symbol: string, image: string) => {
  const k = slhKeygen(generateEntropy()), d = launchDigest({ chainId, factory: fromHex(factory.slice(2).toLowerCase()), creator: fromHex(creator.slice(2).toLowerCase()), name, symbol, image });
  return launchCommit(k.publicKey, d, slhSign(d, k.secretKey));
};
function setup(id: number, port: number) {
  const chain = { id, name: 'fork', nativeCurrency: { name: 'N', symbol: 'N', decimals: 18 }, rpcUrls: { default: { http: [`http://127.0.0.1:${port}`] } } };
  const account = privateKeyToAccount(generatePrivateKey()), transport = http(undefined, { timeout: 120_000 });
  const pub = createPublicClient({ chain, transport }), wal = createWalletClient({ chain, transport, account });
  const send = async (c: Call) => { const gas = ((await pub.estimateGas({ ...c, account })) * 13n) / 10n, hash = await wal.sendTransaction({ ...c, gas }); const r = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 }); if (r.status !== 'success') throw new Error(`reverted, gas ${r.gasUsed} of ${gas}`); return r; };
  return { account, pub, wal, send, fund: () => pub.request({ method: 'anvil_setBalance' as any, params: [account.address, toHex(parseEther('100'))] as any }) };
}
const bal = (pub: any, t: Address, a: Address): Promise<bigint> => pub.readContract({ address: t, abi: erc20, functionName: 'balanceOf', args: [a] });

async function flap(taxBps: number) {
  const { account: me, pub, wal, send, fund } = setup(56, 8556); await fund();
  const name = 'Fork Test', symbol = 'FORK' + taxBps, meta = 'bafkreib' + Math.random().toString(36).slice(2).padEnd(51, 'a').slice(0, 51);
  const t0 = Date.now(), m = F.flapSalt(commitOf(56, F.FLAP, me.address, name, symbol, 'ipfs://x'), taxBps);
  ok(`flap tax ${taxBps}: salt mined`, true, `${Date.now() - t0} ms`);
  const call = F.flapLaunch({ name, symbol, meta, salt: m.salt, creator: me.address, firstBuy: parseEther('0.1'), taxBps });
  const r = await send(call), c = F.flapCreated(r.logs);
  ok('created, at the address the salt predicts', c?.token === m.token && F.flapMadeFrom(m.token, hexToBytes(m.salt)), `${c?.token} gas ${r.gasUsed}`);
  ok('creator and texts in the event', c?.creator === me.address.toLowerCase() && c?.name === name && c?.symbol === symbol && c?.meta === meta);
  const token = m.token, b0 = await bal(pub, token, me.address);
  { const want = quoteFirst('bsc', parseEther('0.1'), taxBps), d = Number(b0 - want) / Number(b0); ok('first buy arrived, as announced', b0 > 0n && Math.abs(d) < 0.001, `${formatEther(b0)}, off by ${(d * 100).toFixed(4)}%`); }
  const q = await F.flapQuote(pub, token, 'buy', parseEther('0.2'));
  await send(F.flapSwap(token, 'buy', parseEther('0.2'), q, 1));
  const b1 = await bal(pub, token, me.address);
  ok('buy gives what was quoted', b1 - b0 === q, `${formatEther(b1 - b0)} of ${formatEther(q)}`);
  const s = await pub.readContract({ address: F.FLAP, abi: flapPortal, functionName: 'getTokenV8Safe', args: [token] });
  ok('state', s.status === 1, JSON.stringify(s, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));
  // sale with a signed permit
  const amount = b1 / 2n, sq = await F.flapQuote(pub, token, 'sell', amount);
  const [nonce, tname] = await Promise.all([pub.readContract({ address: token, abi: erc20, functionName: 'nonces', args: [me.address] }), pub.readContract({ address: token, abi: erc20, functionName: 'name' })]);
  const until = BigInt(Math.floor(Date.now() / 1000) + 86400);
  const sig = await wal.signTypedData({ domain: { name: tname, version: '1', chainId: 56, verifyingContract: token }, types: F.flapPermitTypes, primaryType: 'Permit', message: { owner: me.address, spender: F.FLAP, value: amount, nonce, deadline: until } });
  const e0 = await pub.getBalance({ address: me.address });
  const rs = await send(F.flapSwap(token, 'sell', amount, sq, 1, F.flapPermitData(me.address, amount, until, sig)));
  const got = (await pub.getBalance({ address: me.address })) - e0 + rs.gasUsed * rs.effectiveGasPrice;
  ok('sale with a permit gives what was quoted', got >= (sq * 99n) / 100n, `${formatEther(got)} of ${formatEther(sq)}`);
  // graduation: buy it all the way up
  for (let i = 0; i < 12; i++) {
    const st = await pub.readContract({ address: F.FLAP, abi: flapPortal, functionName: 'getTokenV8Safe', args: [token] });
    if (st.status !== 1) break;
    const x = parseEther('6'), qq = await F.flapQuote(pub, token, 'buy', x).catch(() => 0n);
    if (!qq) { console.log('     no quote for 6 at', formatEther(st.progress)); break; }
    await send(F.flapSwap(token, 'buy', x, qq, 30));
  }
  const st = await pub.readContract({ address: F.FLAP, abi: flapPortal, functionName: 'getTokenV8Safe', args: [token] });
  ok('graduated', st.status === 4, `status ${st.status} pool ${st.pool} progress ${formatEther(st.progress)} price ${formatEther(st.price)}`);
  if (st.status === 4) {
    const b2 = await bal(pub, token, me.address);
    const q2 = await F.flapQuote(pub, token, 'buy', parseEther('0.05'));
    await send(F.flapSwap(token, 'buy', parseEther('0.05'), q2, 5));
    ok('buy after graduation', (await bal(pub, token, me.address)) > b2, formatEther(q2));
    const am = b2 / 10n, q3 = await F.flapQuote(pub, token, 'sell', am);
    await wal.writeContract({ address: token, abi: erc20, functionName: 'approve', args: [F.FLAP, am] });
    await send(F.flapSwap(token, 'sell', am, q3, 5));
    ok('sale after graduation, with an approval', true, formatEther(q3));
  }
}

async function pons(taxBps: number) {
  const { account: me, pub, wal, send, fund } = setup(4663, 8557); await fund();
  const name = 'Fork Test', symbol = 'FORK' + taxBps, terms = await P.ponsTerms(pub);
  const commit = commitOf(4663, P.PONS, me.address, name, symbol, 'ipfs://x');
  const website = P.commitUrl('https://planck.fun', Buffer.from(commit).toString('hex'));
  const call = P.ponsLaunch({ name, symbol, logo: 'ipfs://x', description: 'd', twitter: '', website, creator: me.address, salt: toHex(anySalt(commit)), taxBps, firstBuy: parseEther('0.02'), ...terms });
  const r = await send(call), c = P.ponsCreated(r.logs);
  ok(`pons tax ${taxBps}: created`, !!c && c.creator === me.address.toLowerCase(), `${c?.token} gas ${r.gasUsed}`);
  const token = c!.token;
  const [n, so, lo] = await Promise.all([pub.readContract({ address: token, abi: erc20, functionName: 'name' }), pub.readContract({ address: token, abi: ponsToken, functionName: 'socials' }), pub.readContract({ address: token, abi: ponsToken, functionName: 'logo' })]);
  ok('texts on chain, commitment in the website', n === name && lo === 'ipfs://x' && P.commitIn(so[3]) === Buffer.from(commit).toString('hex'));
  const b0 = await bal(pub, token, me.address);
  { const want = quoteFirst('robinhood', parseEther('0.02'), taxBps), d = Number(b0 - want) / Number(b0); ok('first buy arrived, as announced', b0 > 0n && Math.abs(d) < 0.001, `${formatEther(b0)}, off by ${(d * 100).toFixed(4)}%`); }
  await pub.request({ method: 'evm_increaseTime' as any, params: [30] as any }); await pub.request({ method: 'evm_mine' as any, params: [] as any });
  const q = await P.ponsQuote(pub, token, 'buy', parseEther('0.05'));
  await send(P.ponsSwap(token, 'buy', parseEther('0.05'), q, 2));
  const b1 = await bal(pub, token, me.address);
  ok('buy gives what was quoted', b1 - b0 >= (q * 98n) / 100n, `${formatEther(b1 - b0)} of ${formatEther(q)}`);
  const [sqrt] = await pub.readContract({ address: P.STATE_VIEW, abi: uniswap, functionName: 'getSlot0', args: [P.ponsPoolId(token)] });
  ok('price', P.ponsPrice(sqrt) > 0, `cap ${P.ponsPrice(sqrt) * 1e9} ETH`);
  const logs = await pub.getLogs({ address: P.POOL_MANAGER, event: uniswap.find((x) => x.type === 'event' && x.name === 'Swap') as any, args: { id: P.ponsPoolId(token) } as any, fromBlock: r.blockNumber });
  ok('swaps found by pool', logs.length === 2, String(logs.length));
  await wal.writeContract({ address: token, abi: erc20, functionName: 'approve', args: [P.PERMIT2, maxUint256] });
  const amount = b1 / 2n, sq = await P.ponsQuote(pub, token, 'sell', amount);
  const [, , nonce] = await pub.readContract({ address: P.PERMIT2, abi: permit2Abi, functionName: 'allowance', args: [me.address, token, P.ROUTER] });
  const now = Math.floor(Date.now() / 1000), permit: P.Permit = { details: { token, amount, expiration: now + 3600, nonce }, spender: P.ROUTER, sigDeadline: BigInt(now + 3600) };
  const sig: Hex = await wal.signTypedData({ domain: P.permit2Domain, types: P.permit2Types, primaryType: 'PermitSingle', message: permit });
  const e0 = await pub.getBalance({ address: me.address });
  const rs = await send(P.ponsSwap(token, 'sell', amount, sq, 2, { permit, sig }));
  const got = (await pub.getBalance({ address: me.address })) - e0 + rs.gasUsed * rs.effectiveGasPrice;
  ok('sale gives what was quoted', got >= (sq * 98n) / 100n, `${formatEther(got)} of ${formatEther(sq)}`);
  const fees = await pub.readContract({ address: P.PONS_ESCROW, abi: ponsEscrow, functionName: 'balanceOf', args: [me.address] });
  console.log('     creator fees in escrow now', formatEther(fees));
}

for (const f of process.argv[2] === 'pons' ? [() => pons(0), () => pons(300)] : process.argv[2] === 'flap' ? [() => flap(0), () => flap(300)] : process.argv[2] === 'tax' ? [() => flap(300)] : [() => flap(0), () => flap(300), () => pons(0), () => pons(300)]) {
  try { await f(); } catch (e: any) { failed++; console.log('FAIL', String(e?.shortMessage ?? e?.message ?? e).slice(0, 400), e?.metaMessages?.slice?.(0, 3) ?? '', e?.cause?.data?.errorName ?? '', e?.cause?.signature ?? ''); }
}
console.log(failed ? `${failed} failed` : 'all good');
process.exit(failed ? 1 : 0);
