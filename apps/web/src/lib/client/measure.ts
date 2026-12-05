'use client';
import { PublicKey, type Connection } from '@solana/web3.js';
import { getTokenMetadata, TOKEN_2022_PROGRAM_ID, unpackAccount } from '@solana/spl-token';
import { emitDigest, fromHex, launchCommit, launchDigest, planckAddress, slhVerify, toHex, verifyRawCid, verifyRegistration, type EvmProof, type PlanckProof, type RegistrationDoc } from '@planck/crypto';
import { decodeVault } from '@planck/hohlraum-client';
import { CHAINS, isEvmAddress, type EvmChain } from '../chains';
import { cidOf, publicConfig } from '../config';
import { flapMadeFrom } from '../evm/flap';
import { padFactory, readLaunch } from '../evm/proof';
import { scanRegistration } from '../shared/registration-scan';
import { findCreateV2, isPubkey, signersOf } from '../shared/pump';
import type { MeasureStep } from '../types';
import { get } from './api';
import { conn } from './connection';
import { direct, reader } from './evm';
import { planckWorker } from './worker';

type Emit = (s: MeasureStep[]) => void;
class Stop extends Error {}

function recorder(plan: [string, string][], onStep: Emit) {
  const steps: MeasureStep[] = plan.map(([id, label]) => ({ id, label, status: 'pending' }));
  const publish = () => onStep(steps.map((s) => ({ ...s })));
  const put = (id: string, p: Partial<MeasureStep>) => { Object.assign(steps.find((s) => s.id === id)!, p); publish(); };
  publish();
  return {
    run: (id: string, detail = 'Measuring…') => put(id, { status: 'running', detail }),
    ok: (id: string, detail: string, data?: string) => put(id, { status: 'ok', detail, data }),
    soft: (id: string, status: 'skip' | 'inconclusive', detail: string, data?: string) => put(id, { status, detail, data }),
    fail(id: string, detail: string, data?: string): never {
      for (const s of steps) if (s.status === 'pending' || s.status === 'running') s.status = 'skip';
      put(id, { status: 'fail', detail, data });
      throw new Stop(detail);
    },
    crash(e: unknown) {
      const s = steps.find((x) => x.status === 'running') ?? steps.find((x) => x.status === 'pending');
      if (s) { s.status = 'inconclusive'; s.detail = e instanceof Error ? e.message : 'Could not be read.'; }
      for (const x of steps) if (x.status === 'pending') x.status = 'skip';
      publish();
    },
  };
}

/** Bytes by CID from public gateways. `bound` is true when the bytes hash to the CID. */
async function ipfsJson<T>(cid: string): Promise<{ json: T; bound: boolean | null }> {
  let seen: { json: T; bound: boolean | null } | null = null;
  for (const g of publicConfig.gateways) {
    try {
      const r = await fetch(`${g}/${cid}`, { signal: AbortSignal.timeout(12_000) });
      if (!r.ok) continue;
      const b = new Uint8Array(await r.arrayBuffer());
      const bound = verifyRawCid(cid, b);
      if (bound === false) continue; // a lying gateway
      const json = JSON.parse(new TextDecoder().decode(b)) as T;
      if (bound) return { json, bound };
      seen ??= { json, bound };
    } catch { /* next gateway */ }
  }
  if (seen) return seen;
  throw new Error('The file could not be read. Try again later.');
}

async function creationOf(c: Connection, mint: PublicKey) {
  let before: string | undefined, oldest: string | undefined;
  for (let i = 0; i < 25; i++) {
    const page = await c.getSignaturesForAddress(mint, { limit: 1000, before }, 'confirmed');
    if (page.length) oldest = page[page.length - 1].signature;
    if (page.length < 1000) {
      const tx = oldest ? await c.getTransaction(oldest, { maxSupportedTransactionVersion: 1, commitment: 'confirmed' }) : null;
      return tx && !tx.meta?.err ? tx : null;
    }
    before = oldest;
  }
  return null;
}

const PLAN: [string, string][] = [
  ['mint', 'Read the mint from the chain'], ['create', 'Find the transaction that created it'], ['ipfs', 'Fetch the metadata'],
  ['address', 'Derive the h1 address from the SLH-DSA key'], ['digest', 'Recompute the digest'], ['sig', 'Verify the SLH-DSA signature'],
  ['reg', 'Link the key to the creator'], ['memo', 'Look for a registered key of the creator'], ['order', 'Compare the order of events'], ['vault', 'Look for tokens in a vault'],
];

/** Uses the chain and IPFS only. The site's database is never asked. */
export async function measureMint(mintText: string, onStep: Emit): Promise<void> {
  const r = recorder(PLAN, onStep);
  const c = conn();
  try {
    r.run('mint');
    if (!isPubkey(mintText.trim())) r.fail('mint', 'This is not a Solana address.');
    const mint = new PublicKey(mintText.trim());
    const md = (await getTokenMetadata(c, mint, 'confirmed', TOKEN_2022_PROGRAM_ID).catch(() => null))
      ?? r.fail('mint', 'No Token-2022 metadata here. Planck coins are created with pump.fun create_v2.');
    r.ok('mint', `${md.name} · ${md.symbol}`, mint.toBase58());

    r.run('create', 'Walking back through the history of the mint.');
    const tx = (await creationOf(c, mint)) ?? r.fail('create', 'The creating transaction was not found.');
    const created = findCreateV2(tx) ?? r.fail('create', 'The first transaction of this mint is not a pump.fun create_v2.');
    if (created.mint !== mint.toBase58()) r.fail('create', 'The creating transaction made a different mint.');
    if (!signersOf(tx).includes(created.creator)) r.fail('create', 'The creator did not sign the creating transaction.');
    if (created.name !== md.name || created.symbol !== md.symbol || created.uri !== md.uri) r.fail('create', 'The name, ticker or metadata address changed after creation.');
    r.ok('create', `Creator ${created.creator}`, tx.transaction.signatures[0]);

    r.run('ipfs');
    const cid = cidOf(md.uri) ?? r.fail('ipfs', 'The metadata address has no CID.');
    const { json: meta, bound } = await ipfsJson<Record<string, unknown>>(cid);
    const proof = (meta.planck as PlanckProof | undefined) ?? r.fail('ipfs', 'This coin has no quantum signature.');
    r.ok('ipfs', bound ? 'The bytes hash to the CID.' : 'Fetched. This kind of CID cannot be checked in the browser; the signature below still can.', cid);

    r.run('address');
    if (proof.v !== 1 || proof.scheme !== 'SLH-DSA-SHA2-128s' || !/^[0-9a-f]{64}$/.test(proof.slhPk)) r.fail('address', 'The proof has an unknown format.');
    const pk = fromHex(proof.slhPk);
    if (planckAddress(pk) !== proof.address) r.fail('address', 'The address does not belong to this key.');
    r.ok('address', proof.address, proof.slhPk);

    r.run('digest');
    const digest = emitDigest({ creator: new PublicKey(created.creator).toBytes(), mint: mint.toBytes(), name: created.name, symbol: created.symbol, image: String(meta.image ?? '') });
    if (toHex(digest) !== proof.digest) r.fail('digest', 'The digest does not match the chain. The proof belongs to another coin.', toHex(digest));
    r.ok('digest', 'SHA-256 over creator, mint, name, ticker and image.', toHex(digest));

    r.run('sig', '7,856 bytes of hashes.');
    if (!/^[0-9a-f]{15712}$/.test(proof.sig)) r.fail('sig', 'The signature has the wrong length.');
    const sig = fromHex(proof.sig);
    const good = await planckWorker().slhVerify(sig, digest, pk).catch(() => slhVerify(sig, digest, pk));
    if (!good) r.fail('sig', 'The signature is not valid.');
    r.ok('sig', 'SLH-DSA-SHA2-128s, FIPS 205. Valid.', proof.sig);

    r.run('reg');
    const creator = new PublicKey(created.creator), own = proof.registration === '';
    if (own) {
      // The creator's wallet signed the create transaction. It names the metadata by its hash, and the metadata names this key.
      if (!bound) r.soft('reg', 'inconclusive', 'The creator signed the metadata address, but this kind of address cannot be tied to the bytes in a browser.', tx.transaction.signatures[0]);
      else r.ok('reg', 'The creator’s wallet signed the launch, and the launch carries this key.', tx.transaction.signatures[0]);
    } else {
      if (cidOf(proof.registration) !== proof.registration) r.fail('reg', 'The registration address is not a CID.');
      const { json: doc } = await ipfsJson<RegistrationDoc>(proof.registration);
      if (doc.wallet !== created.creator || doc.slhPk !== proof.slhPk || !verifyRegistration(doc, creator.toBytes())) r.fail('reg', 'The statement does not bind this key to the creator.');
      r.ok('reg', 'The key signed a statement naming the creator wallet.', proof.registration);
    }

    r.run('memo', 'Reading the history of the creator wallet.');
    const scan = await scanRegistration(c, creator, (n) => r.run('memo', `Read ${n} transactions.`), own ? 5 : undefined);
    if (own) {
      if (!scan.first) r.soft('memo', 'skip', 'The creator has no registered key. None is needed: the launch itself carries the key.');
      else if (scan.first.slhPk === proof.slhPk) r.ok('memo', 'The creator also registered this key.', scan.first.signature);
      else r.soft('memo', 'inconclusive', 'The creator has registered another key and did not use it for this coin.', scan.first.signature);
      r.soft('order', 'skip', 'Only matters for a registered key.');
    } else if (!scan.first) {
      if (scan.complete) r.fail('memo', 'The creator never wrote a registration memo.');
      r.soft('memo', 'inconclusive', `No memo in the newest ${scan.scanned} transactions. The wallet has more.`);
      r.soft('order', 'inconclusive', 'Not known without the memo.');
    } else {
      if (scan.first.slhPk !== proof.slhPk) r.fail('memo', 'The earliest memo of this wallet names a different key.', scan.first.signature);
      if (scan.complete) r.ok('memo', 'The earliest memo names this key.', scan.first.signature);
      else r.soft('memo', 'inconclusive', `A matching memo is in the newest ${scan.scanned} transactions, but the wallet has older ones.`, scan.first.signature);
      if (scan.first.slot <= tx.slot) r.ok('order', `Registered in slot ${scan.first.slot}, emitted in slot ${tx.slot}.`);
      else r.soft('order', 'inconclusive', 'The key was registered after the coin was created.');
    }

    r.run('vault');
    const sealed = await sealedIn(c, mint);
    if (sealed.length) r.ok('vault', sealed.map((s) => `${Number(s.amount / 1_000_000n).toLocaleString('en-US')} tokens in ${s.vault.slice(0, 8)}… (${s.state})`).join('; '), sealed[0].vault);
    else r.soft('vault', 'skip', publicConfig.programId ? 'None of the largest holders is an opened vault.' : 'The vault program is not set up.');
  } catch (e) { if (!(e instanceof Stop)) r.crash(e); }
}

const EVM_PLAN: [string, string][] = [
  ['find', 'Ask where the coin was launched'], ['create', 'Read the launch from the chain'], ['ipfs', 'Fetch the proof'],
  ['address', 'Derive the h1 address from the SLH-DSA key'], ['digest', 'Recompute the digest'], ['sig', 'Verify the SLH-DSA signature'], ['salt', 'Compare the coin with the signature'],
];

/** Coins on BNB Chain and Robinhood Chain. Our server only says where to look; the chain is read from public nodes. */
export async function measureEvm(text: string, onStep: Emit): Promise<void> {
  const r = recorder(EVM_PLAN, onStep), token = text.trim().toLowerCase();
  try {
    r.run('find');
    if (!isEvmAddress(token)) r.fail('find', 'This is not an address.');
    const hint = await get<{ chain: EvmChain; hash: `0x${string}`; proof: string | null }>(`/api/proof/${token}`).catch((e) => r.fail('find', e instanceof Error ? e.message : 'Not found.'));
    const chain = hint.chain, i = CHAINS[chain];
    r.ok('find', `${i.name}, on ${i.pad}. This is a hint; the next steps check it.`, hint.hash);

    r.run('create');
    const l = (await readLaunch(direct(chain), chain, hint.hash).catch(() => null)) ?? (await readLaunch(reader(chain), chain, hint.hash).catch((e) => r.fail('create', e instanceof Error ? e.message : 'Could not be read.'))) ?? r.fail('create', 'The transaction was not found.');
    if (l.token !== token) r.fail('create', 'That transaction made a different coin.');
    r.ok('create', `${l.name} · ${l.symbol}. Creator ${l.creator}`, hint.hash);

    r.run('ipfs');
    const cid = hint.proof ?? r.fail('ipfs', 'There is no proof for this coin.');
    const { json: doc } = await ipfsJson<Record<string, unknown>>(cid);
    const proof = (doc.planck as EvmProof | undefined) ?? r.fail('ipfs', 'The file holds no signature.');
    r.ok('ipfs', 'Fetched.', cid);

    r.run('address');
    if (proof.v !== 2 || proof.scheme !== 'SLH-DSA-SHA2-128s' || !/^[0-9a-f]{64}$/.test(proof.slhPk) || !/^[0-9a-f]{64}$/.test(proof.salt)) r.fail('address', 'The proof has an unknown format.');
    const pk = fromHex(proof.slhPk);
    if (planckAddress(pk) !== proof.address) r.fail('address', 'The address does not belong to this key.');
    r.ok('address', proof.address, proof.slhPk);

    r.run('digest');
    const image = String(doc.image ?? ''), digest = launchDigest({ chainId: i.evm, factory: fromHex(padFactory(chain).slice(2)), creator: fromHex(l.creator.slice(2)), name: l.name, symbol: l.symbol, image });
    if (toHex(digest) !== proof.digest) r.fail('digest', 'The digest does not match the chain. The proof belongs to another coin.', toHex(digest));
    r.ok('digest', 'SHA-256 over chain, launchpad, creator, name, ticker and image.', toHex(digest));

    r.run('sig', '7,856 bytes of hashes.');
    if (!/^[0-9a-f]{15712}$/.test(proof.sig)) r.fail('sig', 'The signature has the wrong length.');
    const sig = fromHex(proof.sig);
    if (!(await planckWorker().slhVerify(sig, digest, pk).catch(() => slhVerify(sig, digest, pk)))) r.fail('sig', 'The signature is not valid.');
    r.ok('sig', 'SLH-DSA-SHA2-128s, FIPS 205. Valid.', proof.sig);

    r.run('salt');
    const commit = toHex(launchCommit(pk, digest, sig));
    if (!proof.salt.startsWith(commit)) r.fail('salt', 'The salt does not carry this signature.');
    if (chain === 'bsc') { if (!flapMadeFrom(token, fromHex(proof.salt))) r.fail('salt', 'The address of the coin was not made from this signature.'); r.ok('salt', 'The address of the coin was made from this signature, by the launchpad itself.', proof.salt); }
    else { if (l.commit !== commit || l.logo !== image) r.fail('salt', 'The coin does not name this signature on chain.'); r.ok('salt', 'The coin names the hash of this signature, and the signed image, on chain.', commit); }
  } catch (e) { if (!(e instanceof Stop)) r.crash(e); }
}

/** Largest holders that are opened vaults of the program. */
async function sealedIn(c: Connection, mint: PublicKey) {
  if (!publicConfig.programId) return [];
  const program = new PublicKey(publicConfig.programId);
  const largest = (await c.getTokenLargestAccounts(mint, 'confirmed')).value.filter((v) => v.amount !== '0');
  if (!largest.length) return [];
  const infos = await c.getMultipleAccountsInfo(largest.map((l) => l.address));
  const owners = infos.map((info, i) => (info ? unpackAccount(largest[i].address, info, info.owner).owner : PublicKey.default));
  const ownerInfos = await c.getMultipleAccountsInfo(owners);
  return owners.flatMap((o, i) => {
    const info = ownerInfos[i];
    const v = info?.owner.equals(program) ? decodeVault(info.data) : null;
    return v ? [{ vault: o.toBase58(), amount: BigInt(largest[i].amount), state: v.state }] : [];
  });
}

/** An h1 address is a hash, so the chain cannot be searched for it. The index suggests wallets; each is then checked on chain. */
export async function measureAddress(h1Text: string, onStep: Emit): Promise<void> {
  const h1 = h1Text.trim();
  const r = recorder([['format', 'Read the address'], ['index', 'Ask the index for wallets'], ['memo', 'Check the memo on chain'], ['doc', 'Verify the statement'], ['coins', 'Coins signed by this key']], onStep);
  try {
    r.run('format');
    if (!/^h1[1-9A-HJ-NP-Za-km-z]{20,32}$/.test(h1)) r.fail('format', 'This is not an h1 address.');
    r.ok('format', h1);
    r.run('index');
    const idx = await get<{ wallets: string[]; coins: { mint: string; name: string; symbol: string }[] }>(`/api/identity?address=${encodeURIComponent(h1)}`);
    if (!idx.wallets.length) {
      // A key that was made for launching is linked to its wallet by each coin, not by a memo.
      if (!idx.coins.length) r.fail('index', 'The index knows no wallet and no coin for this address.');
      r.ok('index', 'This key signs coins and has no registration of its own.');
      r.soft('memo', 'skip', 'Each coin carries its own link to the creator.');
      r.soft('doc', 'skip', 'Not needed.');
      r.ok('coins', `${idx.coins.map((x) => `${x.name} (${x.symbol})`).join(', ')}. Check a coin by its mint address.`, idx.coins[0].mint);
      return;
    }
    r.ok('index', `${idx.wallets.length} wallet${idx.wallets.length > 1 ? 's' : ''}. This is a hint; the next steps check it.`, idx.wallets[0]);
    r.run('memo');
    const wallet = new PublicKey(idx.wallets[0]);
    const scan = await scanRegistration(conn(), wallet, (n) => r.run('memo', `Read ${n} transactions.`));
    const first = scan.first ?? r.fail('memo', 'No registration memo was found on chain.');
    if (planckAddress(fromHex(first.slhPk)) !== h1) r.fail('memo', 'The earliest memo of this wallet names a different key.');
    r.ok('memo', `Written in slot ${first.slot} by ${wallet.toBase58()}`, first.signature);
    r.run('doc');
    const { json: doc } = await ipfsJson<RegistrationDoc>(first.cid);
    if (doc.slhPk !== first.slhPk || !verifyRegistration(doc, wallet.toBytes())) r.fail('doc', 'The statement is not valid.');
    r.ok('doc', 'The key signed a statement naming this wallet.', first.cid);
    if (idx.coins.length) r.ok('coins', idx.coins.map((x) => `${x.name} (${x.symbol})`).join(', '), idx.coins[0].mint);
    else r.soft('coins', 'skip', 'None in the index.');
  } catch (e) { if (!(e instanceof Stop)) r.crash(e); }
}
