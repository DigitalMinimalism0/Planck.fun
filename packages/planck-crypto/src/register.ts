import { base58 } from '@scure/base';
import { assertLen, concat, equal, fromHex, toHex, utf8 } from './bytes';
import { DOMAIN_REGISTER, N, SLH_PK_LEN, SLH_SIG_LEN } from './constants';
import { slhSign, slhVerify } from './emit';
import type { Bytes, RegistrationDoc, SlhKeys } from './types';

export function registrationStatement(wallet: Bytes, slhPk: Bytes): Bytes {
  assertLen(wallet, N, 'wallet');
  assertLen(slhPk, SLH_PK_LEN, 'slhPk');
  return concat(utf8(DOMAIN_REGISTER), wallet, slhPk);
}

export function signRegistration(wallet: Bytes, walletBase58: string, keys: SlhKeys): RegistrationDoc {
  const statement = registrationStatement(wallet, keys.publicKey);
  if (base58.encode(wallet) !== walletBase58) throw new Error('wallet: the bytes and the base58 text are not the same key');
  const sig = slhSign(statement, keys.secretKey);
  return { v: 1, wallet: walletBase58, slhPk: toHex(keys.publicKey), statementHex: toHex(statement), sig: toHex(sig) };
}

/** Rebuilds the statement from the expected wallet, so a document cannot bring its own. Never throws. */
export function verifyRegistration(doc: RegistrationDoc, wallet: Bytes): boolean {
  try {
    if (doc.v !== 1 || wallet.length !== N || doc.wallet !== base58.encode(wallet)) return false;
    if (!/^[0-9a-f]{64}$/.test(doc.slhPk) || !/^[0-9a-f]+$/.test(doc.statementHex)) return false;
    if (doc.sig.length !== SLH_SIG_LEN * 2 || !/^[0-9a-f]+$/.test(doc.sig)) return false;
    const pk = fromHex(doc.slhPk);
    const statement = registrationStatement(wallet, pk);
    return equal(statement, fromHex(doc.statementHex)) && slhVerify(fromHex(doc.sig), statement, pk);
  } catch {
    return false;
  }
}

const MEMO = /^planck:v1:key:([0-9a-f]{64}):([A-Za-z0-9]{1,128})$/;

export function registrationMemo(slhPkHex: string, cid: string): string {
  const memo = `planck:v1:key:${slhPkHex}:${cid}`;
  if (!MEMO.test(memo)) throw new Error('memo: the key or the cid is not valid');
  return memo;
}

export function parseRegistrationMemo(memo: string): { slhPk: string; cid: string } | null {
  const m = MEMO.exec(memo);
  return m ? { slhPk: m[1], cid: m[2] } : null;
}
