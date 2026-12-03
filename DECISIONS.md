# Decisions

Choices made where the brief was open, or where following it word for word would have caused a problem.
Each entry says what was done and why.

## Security

1. **Strangers cannot freeze a vault.** The brief says: if any buffer exists for a vault, never sign different
   parameters. But anyone can open a buffer on anyone's vault (the payer is part of its address), so a stranger
   could block every withdrawal for a little rent. The client therefore only counts a buffer if it holds our own
   signature bytes, or if our own wallet opened it. All others are ignored. Exact rules: `packages/planck-crypto/API.md`.
2. **`write_chunk` may overwrite, and the payer may close a buffer once its vault is a tombstone.** Without this, a
   bad write or a withdrawal finished through another buffer would lock the rent forever. It is safe: a tombstoned
   vault can never be withdrawn from again.
3. **Anyone may execute `withdraw`; the buffer's payer gets the rent back.** Every output is fixed by the signed
   digest, so it does not matter who sends the transaction. It also means a stolen wallet key cannot block a withdrawal.
4. **Small remainders stay in the tombstone.** Solana rejects a transfer that leaves the target below the minimum
   rent balance. If the leftover SOL is too small to open the next vault, it stays put and `forward` can move it later.
5. **The image is uploaded before signing.** The digest covers the image address, so that address must exist first.
   `POST /api/emit/image` pins it, then the browser signs, then `POST /api/emit/prepare` pins the metadata.
6. **The browser does not need the RPC key.** If `NEXT_PUBLIC_RPC_URL` is empty, the browser talks to `/api/rpc`, a
   same-site proxy that only allows the methods the app uses.

## Platform

7. **No address lookup table in the pump SDK.** The SDK (4.3.1) does not ship one, so the app takes one from
   `NEXT_PUBLIC_PUMP_ALT`, and splits into two transactions if the first does not fit in 1,232 bytes.
8. **Shared keys come from the global environment.** `RPC_URL` falls back to `SOLANA_RPC_URL`. `OPENAI_API_KEY` is
   read as is. Values are never copied into this repository.
9. **Local development needs no accounts.** Without `DATABASE_URL` the app uses an embedded Postgres (PGlite) in
   `.pgdata`. Without `PINATA_JWT` it pins to a local folder using real CIDv1 addresses. Both are refused in production.
10. **The program is built in WSL.** This Windows machine has no Windows SDK, so Rust cannot link here. Ubuntu 24.04 is
    installed in `E:\AppData\WSL`. `scripts/setup-wsl.sh` installs the tools; `pnpm program:*` calls into it.
11. **End-to-end emit runs on a local validator with pump.fun cloned from mainnet.** It spends no real money.
    A small mainnet test is left to the owner.
12. **Next.js 15 and web3.js v1** as asked, although newer major versions exist.
