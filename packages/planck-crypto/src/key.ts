import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { randomBytes } from '@noble/hashes/utils.js';
import { slh_dsa_sha2_128s } from '@noble/post-quantum/slh-dsa.js';
import { base58 } from '@scure/base';
import { entropyToMnemonic, mnemonicToEntropy } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { assertLen, concat, u32be, utf8 } from './bytes';
import {
  DOMAIN_ADDRESS, ENTROPY_LEN, HKDF_SALT, INFO_SLH, INFO_VAULT_PUB, INFO_VAULT_SK, N, PHRASE_WORDS, SLH_PK_LEN,
  SLH_SEED_LEN,
} from './constants';
import { BadPhrase } from './errors';
import type { Bytes, SlhKeys, VaultSecrets } from './types';
import { wotsKeygen } from './wots';

export function generateEntropy(): Bytes {
  return randomBytes(ENTROPY_LEN);
}

export function entropyToPhrase(entropy: Bytes): string {
  assertLen(entropy, ENTROPY_LEN, 'entropy');
  return entropyToMnemonic(entropy, wordlist);
}

/** Accepts extra spaces, line breaks and capitals. Throws BadPhrase on anything else. */
export function phraseToEntropy(phrase: string): Bytes {
  const words = phrase.normalize('NFKD').trim().toLowerCase().split(/\s+/);
  if (words.length !== PHRASE_WORDS) throw new BadPhrase(`it needs ${PHRASE_WORDS} words`);
  const unknown = words.findIndex((w) => !wordlist.includes(w));
  if (unknown >= 0) throw new BadPhrase(`word ${unknown + 1} is not in the list`);
  try {
    return mnemonicToEntropy(words.join(' '), wordlist);
  } catch {
    throw new BadPhrase('the checksum does not match');
  }
}

function derive(entropy: Bytes, info: Bytes, length: number): Bytes {
  assertLen(entropy, ENTROPY_LEN, 'entropy');
  return hkdf(sha256, entropy, utf8(HKDF_SALT), info, length);
}

export function slhSeed(entropy: Bytes): Bytes {
  return derive(entropy, utf8(INFO_SLH), SLH_SEED_LEN);
}

export function slhKeygen(entropy: Bytes): SlhKeys {
  const seed = slhSeed(entropy);
  const { publicKey, secretKey } = slh_dsa_sha2_128s.keygen(seed);
  seed.fill(0);
  return { publicKey, secretKey };
}

export function vaultSecrets(entropy: Bytes, index: number): VaultSecrets {
  const i = u32be(index);
  const sk = derive(entropy, concat(utf8(INFO_VAULT_SK), i), N);
  const pub = derive(entropy, concat(utf8(INFO_VAULT_PUB), i), N);
  return { index, sk, pub, vaultId: wotsKeygen(sk, pub).vaultId };
}

export function planckAddress(slhPk: Bytes): string {
  assertLen(slhPk, SLH_PK_LEN, 'slhPk');
  return 'h1' + base58.encode(sha256(concat(utf8(DOMAIN_ADDRESS), slhPk)).slice(0, 20));
}
