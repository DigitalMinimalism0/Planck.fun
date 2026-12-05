/** Byte sizes and domain strings. Changing any of these breaks existing vaults and proofs. */
export const W = 16;
export const LEN1 = 64;
export const LEN2 = 3;
export const LEN = 67;
export const N = 32;
/** pub (32) + 67 chains of 32 bytes. */
export const SIG_LEN = 2176;

export const SLH_SEED_LEN = 48;
export const SLH_PK_LEN = 32;
export const SLH_SK_LEN = 64;
export const SLH_SIG_LEN = 7856;

export const ENTROPY_LEN = 32;
export const PHRASE_WORDS = 24;
export const MAX_VAULT_INDEX = 0xffffffff;
export const U64_MAX = 0xffffffffffffffffn;

export const HKDF_SALT = 'planck.fun/v1';
export const INFO_SLH = 'slh';
export const INFO_VAULT_SK = 'hohlraum/sk/';
export const INFO_VAULT_PUB = 'hohlraum/pub/';
export const DOMAIN_ADDRESS = 'planck.fun/addr/v1';
export const DOMAIN_EMIT = 'planck.fun/emit/v1\n';
export const DOMAIN_LAUNCH = 'planck.fun/launch/v1\n';
export const DOMAIN_COMMIT = 'planck.fun/commit/v1\n';
export const DOMAIN_REGISTER = 'planck.fun/register/v1\n';
export const DOMAIN_WITHDRAW = 'planck.fun/hohlraum/withdraw/v1';
export const DOMAIN_SPECTRUM = 'planck.fun/spectrum/v1';

/** argon2id cost. m is in KiB: 65536 KiB = 64 MiB. */
export const ARGON2 = { name: 'argon2id', m: 65536, t: 3, p: 1 } as const;
