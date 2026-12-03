# @planck/crypto public surface (contract)

```
constants.ts  W=16 LEN1=64 LEN2=3 LEN=67 N=32 SIG_LEN=2176 SLH_SIG_LEN=7856 …
bytes.ts      concat(...parts), u8, u16be, u32be, u64le, toHex, fromHex, utf8, equal
key.ts        generateEntropy(): Bytes
              entropyToPhrase(e): string            phraseToEntropy(p): Bytes   (trims, lowercases, throws on bad checksum)
              slhKeygen(entropy): SlhKeys
              vaultSecrets(entropy, i): VaultSecrets
              planckAddress(slhPk): string          // "h1" + base58(SHA256("planck.fun/addr/v1" ‖ slhPk)[0..20])
storage.ts    sealEntropy(entropy, password): Promise<SealedKey>
              openSealed(sealed, password): Promise<Bytes>      // throws WrongPassword
emit.ts       emitDigest(input): Bytes
              slhSign(digest, secretKey): Bytes     slhVerify(sig, digest, publicKey): boolean
              verifyPlanckProof(proof, input): { ok: boolean; checks: {name, ok, detail}[] }
register.ts   registrationStatement(wallet32, slhPk): Bytes
              signRegistration(wallet32, walletBase58, keys): RegistrationDoc
              verifyRegistration(doc, wallet32): boolean
              registrationMemo(slhPkHex, cid): string  parseRegistrationMemo(s): {slhPk, cid} | null
wots.ts       wotsKeygen(sk, pub): { pk: Bytes[]; vaultId: Bytes }
              wotsDigits(digest): number[]          // 67
              wotsSign(sk, pub, digest, onChain?): Bytes   // 2176 B = pub ‖ 67×32
              wotsRecoverVaultId(sig, digest): Bytes       wotsVerify(sig, digest, vaultId): boolean
hohlraum.ts   withdrawDigest(params): Bytes
              decideSigning({ sk, pub, vaultId, params, buffers, journal, ownPayer }): SigningDecision
              signWithdraw(guarded): the ONLY path that calls wotsSign for a vault. It takes the
              buffers and the journal, runs decideSigning, throws on 'refuse', and calls
              `commit(entry)` (journal write, awaited) before it returns a signature.
worker.ts / worker-client.ts   slhKeygen, slhSign, wotsSign off the main thread with progress
```

## decideSigning rules (why they differ from the one-line brief)

Anyone can open a buffer on anyone's vault, since the PDA seed includes the payer. If any foreign
buffer blocked signing, a stranger could freeze a vault for the price of some rent. So:

1. A journal entry for the vault wins: same digest → resume, different digest → refuse.
2. A buffer is *genuine* if `written >= 64` and its first `written` bytes equal our own deterministic
   signature for that buffer's parameters. Genuine + same params → resume. Genuine + different → refuse.
3. A buffer whose payer is the connected wallet and that has `written < 64` counts as intent:
   same params → resume, different → refuse (the user may cancel it with cancel_buffer if written == 0).
4. Every other buffer is noise and is ignored.
Computing a candidate signature locally to compare it is not publishing it; it must never leave the function.

Evidence is ranked, so that a copied signature cannot replace the real one (see `decideSigning`):
a complete valid signature on chain > our signature bytes in our own wallet's buffer > rules 2 and 3 for the rest.
Two additions to the rules above, both on the safe side:

- A complete valid signature for other parameters refuses even against the journal. Strangers cannot make one.
- A buffer that shows our `pub` but matches nothing we can rebuild refuses when there is no better evidence.
  `pub` is secret until a signature leaves the signer, so this can only happen after we signed something.

## signWithdraw: what the web app must do

- Order: `decideSigning` → open our own buffer on chain → `signWithdraw` → write chunks → withdraw.
  Open the buffer first. If the journal and the page memory are both lost after signing, the buffer is the only trace.
  Do not cancel a buffer after its signature was returned.
- `commit(entry)` is insert-if-absent in one IndexedDB transaction and returns the stored entry. Never overwrite.
- `readJournal()` reads the entry of this vault from IndexedDB each time, not from a cache.
- Pass every buffer of the vault, from any payer, with the full 2176-byte `sig`. Other shapes throw.
- Journal text: `vaultId`, `digest`, `next` in hex. `recipient`, `mint` in base58. `amount` in decimal.
- `pending` of a refusal can come from chain data. Show the recipient and ask before continuing with it.

## Worker

`createPlanckWorker(() => new Worker(new URL('@planck/crypto/worker', import.meta.url), { type: 'module' }))` from
`@planck/crypto/worker-client`: slhKeygen, slhSign, slhVerify, sealEntropy, openSealed, terminate. Vault signing stays on
the main thread (about 1 ms); `signWithdraw` awaits `onProgress` once per chain. `@planck/crypto/wots` has the raw signer
for vectors and tests only.

Other exports: `cidV1Raw`, `verifyRawCid`, `spectralLines`, `journalEntry`, and the errors `WrongPassword`, `BadSealedKey`,
`BadPhrase`, `SigningRefused`, `JournalError`, `WorkerTimeout`, `WorkerStopped`.
`verifyPlanckProof` works offline. It does not fetch the registration: run `verifyRegistration` on it as well.
