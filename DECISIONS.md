# Decisions

Choices made where the brief was open, or where following it word for word would have caused a problem.
Each entry says what was done and why.

## Security

1. **Strangers cannot freeze a vault.** The brief says: if any buffer exists for a vault, never sign different
   parameters. But anyone can open a buffer on anyone's vault (the payer is part of its address), so a stranger
   could block every withdrawal for a little rent. The client therefore only counts a buffer if it holds our own
   signature bytes, or if our own wallet opened it. All others are ignored. Exact rules: `packages/planck-crypto/API.md`.
2. **The payer may close a buffer once its vault is a tombstone, or while nothing is written in it.** Otherwise a
   withdrawal finished through another buffer would lock the rent forever. It is safe: a tombstoned vault can never be
   withdrawn from again. (Written bytes never change, see entry 18.)
3. **Anyone may execute `withdraw`; the buffer's payer gets the rent back.** Every output is fixed by the signed
   digest, so it does not matter who sends the transaction. It also means a stolen wallet key cannot block a withdrawal.
4. **Small remainders stay in the tombstone.** Solana rejects a transfer that leaves the target below the minimum
   rent balance. If the leftover SOL is too small to open the next vault, it stays put and `forward` can move it later.
5. **The image is uploaded before signing.** The digest covers the image address, so that address must exist first.
   `POST /api/emit/image` pins it, then the browser signs, then `POST /api/emit/prepare` pins the metadata.
6. **The browser does not need the RPC key.** If `NEXT_PUBLIC_RPC_URL` is empty, the browser talks to `/api/rpc`, a
   same-site proxy that only allows the methods the app uses.

## Platform

7. **No address lookup table in the pump SDK.** The SDK (4.3.1) does not ship one. A public table found on mainnet
   (`Hyif6eWb…`, run by an unknown party) brings create + first buy + fee + seal from over 1,232 bytes down to 1,146.
   Entries in such a table can be added but never changed, so it cannot redirect funds. If it is missing, the app
   falls back to several transactions. Then the first buy is no longer in the same transaction as the create, so
   another buyer could get in between. Set `NEXT_PUBLIC_PUMP_ALT` to a table you control to avoid relying on it.
8. **Shared keys come from the global environment.** `RPC_URL` falls back to `SOLANA_RPC_URL`. `OPENAI_API_KEY` is
   read as is. Values are never copied into this repository.
9. **Local development needs no accounts.** Without `DATABASE_URL` the app uses an embedded Postgres (PGlite) in
   `.pgdata`. Without `PINATA_JWT` it pins to a local folder using real CIDv1 addresses. Both are refused in production.
10. **The program is built in WSL.** This Windows machine has no Windows SDK, so Rust cannot link here. Ubuntu 24.04 is
    installed in `E:\AppData\WSL`. `scripts/setup-wsl.sh` installs the tools; `pnpm program:*` calls into it.
11. **End-to-end emit runs on a local validator with pump.fun cloned from mainnet.** It spends no real money.
    A small mainnet test is left to the owner.
12. **Next.js 15 and web3.js v1** as asked, although newer major versions exist.
13. **Image model.** `gpt-image-1` from the brief does not exist for the key on this machine, so `.env.example` names
    `gpt-image-2.6-flare`. The pictures were made with `gpt-image-2.6-sunburst`.
14. **One wallet approval for a withdrawal.** The signature is computed before the buffer exists on chain, so that all
    transactions can be approved at once as the brief asks. The journal is written first, and after the buffer is
    confirmed the app looks for other buffers again before it publishes any signature bytes.
15. **The first seal also opens the vault.** An unopened vault cannot be told apart from a normal address on chain, so
    `/measure` could not see that tokens are sealed. Opening it costs about 0.0014 SOL of rent.
16. **`/measure` by `h1…` address needs a hint.** The address is a hash, so the chain cannot be searched for it. The
    site's index suggests a wallet, and that wallet is then checked on chain. Measuring a mint never asks the index.
17. **A stuck vault has a way out (`skip`).** A vault signs once. If it signed a payment that can never succeed, such as
    a hostile token that refuses to move, everything else in it would be stuck forever. So 7 days after a valid
    signature is fully on chain, anyone may call `skip`: nothing is paid, and everything moves to the next vault that
    the same signature names. Nobody can gain from it. Before signing, the app also does a dry run of token payments.
18. **The signature buffer is append-only.** A retry may repeat the same bytes, but may not change them. The buffer is
    the record that a vault has signed, so a stolen wallet must not be able to erase it.
    A wrong upload therefore locks that wallet's buffer, but any other wallet can open its own.
19. **Program format SBPF v3.** Devnet refuses older formats. Mainnet has had v3 enabled since epoch 993 (checked on
    2026-12-03). The program is 227,888 bytes. Its rent was about 1.16 SOL on mainnet that day.
20. **Only associated token accounts are supported.** Tokens sent to another token account that a vault owns cannot be
    moved. The app only ever shows and uses the associated account.
21. **Not deployed to devnet yet.** That needs a deployer key file, which the owner provides. Until then the same program
    file runs on a local test chain with pump.fun copied from mainnet, and the whole site is tested against it in a real
    browser (`apps/web/e2e/local/flow.mts`). `pnpm program:deploy` is checked up to the point where it needs a funded key.
22. **Second design.** The owner asked for clear sections, an easier flow, a quantum look and no old-book yellow, while
    keeping the texture of the first design. So: the same grain, halftone and serif type on cool silver paper with one
    blue. Labels are plain (Launch, Vault, Verify, quantum key). Routes keep their names from the brief. See `docs/DESIGN.md`.
23. **The 24 words can be copied.** Many people use a password manager. The page says to paste them only there.
    The check afterwards asks for three of the words as multiple choice, which is easier on a phone.
24. **No loading skeleton on the coin page.** It made a coin that does not exist answer 200 instead of 404. A moving line
    on the clicked card shows that the page is coming.
25. **Wallet code loads about a second after the page, or at the first touch.** The styles are inline. This keeps every page
    at 90 or more in Lighthouse on a phone.
26. **Trades and charts come from the chain.** The server reads the bonding curve's transactions and keeps them in the
    database. Anything that is not clearly a buy or a sale is left out.
