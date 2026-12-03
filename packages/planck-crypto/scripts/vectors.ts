import { createHash } from 'node:crypto';
import {
  cidV1Raw, emitDigest, entropyToPhrase, fromHex, planckAddress, registrationMemo, registrationStatement,
  signRegistration, slhKeygen, slhSign, toHex, utf8, vaultSecrets, withdrawDigest, wotsDigits, wotsKeygen,
} from '../src/index';
import { slhSeed } from '../src/key';
import { wotsSign } from '../src/wots';
import { base58 } from '@scure/base';

/** Fixed test bytes: SHA256("planck.fun/test-vector/" + label). */
const bytes = (label: string) => new Uint8Array(createHash('sha256').update(`planck.fun/test-vector/${label}`).digest());
const fill = (b: number) => new Uint8Array(32).fill(b);
const seq = Uint8Array.from({ length: 32 }, (_, i) => i);
const flip = (b: Uint8Array, at: number, bit = 1) => {
  const out = b.slice();
  out[at] ^= bit;
  return out;
};
const ENTROPY = bytes('entropy');

function keys() {
  const slh = slhKeygen(ENTROPY);
  return {
    entropy: toHex(ENTROPY),
    phrase: entropyToPhrase(ENTROPY),
    slhSeed: toHex(slhSeed(ENTROPY)),
    slhPk: toHex(slh.publicKey),
    address: planckAddress(slh.publicKey),
    vaults: [0, 1, 255, 256, 65536].map((i) => {
      const v = vaultSecrets(ENTROPY, i);
      return { index: i, sk: toHex(v.sk), pub: toHex(v.pub), vaultId: toHex(v.vaultId) };
    }),
  };
}

function wots() {
  const v0 = vaultSecrets(ENTROPY, 0);
  const v1 = vaultSecrets(ENTROPY, 1);
  const make = (name: string, sk: Uint8Array, pub: Uint8Array, digest: Uint8Array) => {
    const { pk, vaultId } = wotsKeygen(sk, pub);
    return { name, sk, pub, pk, vaultId, digest, digits: wotsDigits(digest), sig: wotsSign(sk, pub, digest) };
  };
  const cases = [
    make('digest-all-00', v0.sk, v0.pub, fill(0x00)),
    make('digest-all-ff', v0.sk, v0.pub, fill(0xff)),
    make('digest-sequential', v0.sk, v0.pub, seq),
    make('digest-random-1', v0.sk, v0.pub, bytes('digest-1')),
    make('digest-random-2', v1.sk, v1.pub, bytes('digest-2')),
    make('digest-random-3', v1.sk, v1.pub, bytes('digest-3')),
    make('zero-secrets', fill(0), fill(0), bytes('digest-4')),
    make('ff-secrets', fill(0xff), fill(0xff), bytes('digest-5')),
  ];

  const base = cases[3];
  const bad = (name: string, reason: string, sig: Uint8Array, digest = base.digest, vaultId = base.vaultId) =>
    ({ name, vaultId: toHex(vaultId), digest: toHex(digest), sig: toHex(sig), reason });
  const chainAt = (i: number) => 32 + 32 * i;
  const swapped = base.sig.slice();
  swapped.set(base.sig.slice(chainAt(0), chainAt(1)), chainAt(1));
  swapped.set(base.sig.slice(chainAt(1), chainAt(2)), chainAt(0));
  // Raise one digit and advance its chain, as a forger would. Only the checksum stops this.
  const k = base.digits.findIndex((d) => d < 15);
  const raisedDigest = base.digest.slice();
  raisedDigest[k >> 1] += k % 2 === 0 ? 16 : 1;
  const raised = base.sig.slice();
  raised.set(
    createHash('sha256').update(base.pub).update(Uint8Array.of(k, base.digits[k]))
      .update(base.sig.slice(chainAt(k), chainAt(k + 1))).digest(),
    chainAt(k),
  );
  const invalid = [
    bad('pub-first-bit', 'one bit flipped in pub', flip(base.sig, 0, 0x80)),
    bad('pub-last-bit', 'one bit flipped in pub', flip(base.sig, 31)),
    bad('chain-first', 'one bit flipped in chain 0', flip(base.sig, chainAt(0))),
    bad('chain-middle', 'one bit flipped in chain 33', flip(base.sig, chainAt(33) + 16)),
    bad('chain-checksum', 'one bit flipped in chain 64 (checksum)', flip(base.sig, chainAt(64))),
    bad('chain-last', 'one bit flipped in chain 66, last byte', flip(base.sig, 2175)),
    bad('wrong-digest', 'signature of another digest', base.sig, bytes('digest-other')),
    bad('digest-one-bit', 'one bit flipped in the digest', base.sig, flip(base.digest, 31)),
    bad('wrong-vault', 'vaultId of another key', base.sig, base.digest, v1.vaultId),
    bad('swapped-chains', 'chains 0 and 1 swapped', swapped),
    bad('raised-digit', `digit ${k} raised by one and chain ${k} advanced, checksum unchanged`, raised, raisedDigest),
    bad('all-zero', 'signature of zeros', new Uint8Array(2176)),
    bad('truncated-2175', 'truncated: last byte missing, only where the length can be represented', base.sig.slice(0, 2175)),
    bad('truncated-2144', 'truncated: last chain missing, only where the length can be represented', base.sig.slice(0, 2144)),
  ];
  return {
    cases: cases.map((c) => ({
      name: c.name, sk: toHex(c.sk), pub: toHex(c.pub), pk: c.pk.map(toHex), vaultId: toHex(c.vaultId),
      digest: toHex(c.digest), digits: c.digits, sig: toHex(c.sig),
    })),
    invalid,
  };
}

function withdraw() {
  const sol = new Uint8Array(32);
  const next = vaultSecrets(ENTROPY, 1).vaultId;
  const make = (name: string, mint: Uint8Array, amount: bigint, nextVaultId = next) => {
    const p = { programId: bytes('program'), vaultPda: bytes('vault-pda'), recipient: bytes('recipient'), mint, amount, nextVaultId };
    return {
      name, programId: toHex(p.programId), vaultPda: toHex(p.vaultPda), recipient: toHex(p.recipient), mint: toHex(mint),
      amount: amount.toString(), nextVaultId: toHex(nextVaultId), digest: toHex(withdrawDigest(p)),
    };
  };
  return {
    cases: [
      make('sol', sol, 1_500_000_000n),
      make('spl', bytes('mint'), 123_456_789n),
      make('sol-amount-0', sol, 0n),
      make('spl-amount-0', bytes('mint'), 0n),
      make('sol-amount-1', sol, 1n),
      make('sol-amount-byte-order', sol, 0x0102030405060708n),
      make('sol-amount-u64-max', sol, 18446744073709551615n),
      make('spl-amount-u64-max', bytes('mint'), 18446744073709551615n),
      make('sol-other-next', sol, 1_500_000_000n, vaultSecrets(ENTROPY, 2).vaultId),
    ],
  };
}

function emit() {
  const slh = slhKeygen(ENTROPY);
  const image = `ipfs://${cidV1Raw(utf8('image'))}`;
  const make = (name: string, fields: { name: string; symbol: string; image: string }, sign = true) => {
    const input = { creator: bytes('creator'), mint: bytes('mint'), ...fields };
    const digest = emitDigest(input);
    return {
      name, creator: toHex(input.creator), mint: toHex(input.mint), tokenName: input.name, symbol: input.symbol, image: input.image,
      nameUtf8: toHex(utf8(input.name)), symbolUtf8: toHex(utf8(input.symbol)), imageUtf8: toHex(utf8(input.image)),
      digest: toHex(digest), slhPk: toHex(slh.publicKey), sig: sign ? toHex(slhSign(digest, slh.secretKey)) : '', valid: true,
    };
  };
  const ascii = make('ascii', { name: 'Planck', symbol: 'H', image });
  const unicode = make('unicode', { name: 'Hohlraum 普朗克 ℏ', symbol: 'ħν', image });
  const empty = make('empty-strings', { name: '', symbol: '', image: '' });
  const sig = fromHex(ascii.sig);
  const tampered = (name: string, change: Partial<typeof ascii>) => ({ ...ascii, name, ...change, valid: false });
  return {
    cases: [ascii, unicode, empty],
    // Same bytes in a row, split at another place. The length prefixes must tell them apart.
    digestOnly: [
      make('split-ab-c', { name: 'ab', symbol: 'c', image: '' }, false),
      make('split-a-bc', { name: 'a', symbol: 'bc', image: '' }, false),
    ].map(({ sig: _sig, slhPk: _pk, valid: _valid, ...rest }) => rest),
    tampered: [
      tampered('sig-first-bit', { sig: toHex(flip(sig, 0)) }),
      tampered('sig-last-bit', { sig: toHex(flip(sig, sig.length - 1)) }),
      tampered('sig-of-other-digest', { sig: unicode.sig }),
      tampered('wrong-key', { slhPk: toHex(flip(slh.publicKey, 5)) }),
    ],
  };
}

function register() {
  const slh = slhKeygen(ENTROPY);
  const wallet = bytes('wallet');
  const other = bytes('wallet-other');
  const doc = signRegistration(wallet, base58.encode(wallet), slh);
  const cid = cidV1Raw(utf8(JSON.stringify(doc)));
  const tampered = (name: string, change: object, w = wallet) => ({ name, wallet: toHex(w), doc: { ...doc, ...change }, valid: false });
  return {
    cases: [{
      name: 'valid', wallet: toHex(wallet), statement: toHex(registrationStatement(wallet, slh.publicKey)), doc,
      cid, memo: registrationMemo(doc.slhPk, cid), valid: true,
    }],
    tampered: [
      tampered('checked-for-other-wallet', {}, other),
      tampered('wallet-replaced', { wallet: base58.encode(other) }, other),
      tampered('wallet-and-statement-replaced', {
        wallet: base58.encode(other), statementHex: toHex(registrationStatement(other, slh.publicKey)),
      }, other),
      tampered('statement-replaced', { statementHex: toHex(registrationStatement(other, slh.publicKey)) }),
      tampered('key-replaced', { slhPk: toHex(flip(slh.publicKey, 0)) }),
      tampered('sig-bit', { sig: toHex(flip(fromHex(doc.sig), 100)) }),
    ],
  };
}

/** File name to file text. The same every time. */
export function buildVectors(): Record<string, string> {
  const text = (v: unknown) => JSON.stringify(v, null, 2) + '\n';
  return {
    'keys.json': text(keys()),
    'wots.json': text(wots()),
    'withdraw.json': text(withdraw()),
    'emit.json': text(emit()),
    'register.json': text(register()),
  };
}
