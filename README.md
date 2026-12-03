# Planck.fun

A token launchpad on pump.fun with post-quantum provenance.

![Home page](docs/screenshots/home.webp)

> **The Hohlraum program has not been audited.** Do not put more into it than you can afford to lose.

It does three things:

- **Emit.** Create a coin on pump.fun from your own wallet. You are the creator, so pump.fun's creator fee goes to you.
  Each coin carries an SLH-DSA signature (FIPS 205, built only on SHA-256) in its IPFS metadata.
- **Hohlraum.** A vault program on Solana. Funds leave only with a one-time WOTS signature that the chain checks.
  There is no ed25519 path, no admin, no pause and no fee.
- **Measure.** Check any coin in the browser, using only Solana and IPFS.

## What it does not protect

- The coin itself, trading on pump.fun, and everything else in your wallet still rely on ed25519.
- Until `pnpm program:finalize` is run, the upgrade key could replace the vault program.
- Whoever has your 24 words has your vaults. There is no recovery without them.
- A vault address signs once. The app guards this with the chain and with a journal in your browser. Do not use the same
  words in two browsers at the same moment to withdraw from the same vault.
- Transfers on pump.fun, the RPC provider and the IPFS gateways are third parties.

## Screenshots

| Emit | Hohlraum |
|---|---|
| ![Emit](docs/screenshots/emit.webp) | ![Hohlraum](docs/screenshots/hohlraum.webp) |
| **Measure** | **Annalen** |
| ![Measure](docs/screenshots/measure.webp) | ![Annalen](docs/screenshots/annalen.webp) |

## Status

Work in progress. Snapshot of 3 December 2026.

- The site builds, and its pages open with a local database. They have not been tried with a real wallet on mainnet.
- No devnet or mainnet deployment of the vault program is recorded yet. It has not been audited.
- The reference images used to design the artwork belong to other people and are not in this repository.
  `pnpm assets:gen` needs them, so it does not run from a clean copy. The finished artwork is included.
- All tests pass on this snapshot: 103 for the site, crypto library and client, and 62 for the vault program.
- The full browser test on a local copy of Solana (`apps/web/e2e`) is still being written.

## Layout

| Path | What |
|---|---|
| `apps/web` | The site (Next.js 15) |
| `packages/planck-crypto` | All cryptography, for browser and Node, with test vectors |
| `programs/hohlraum` | The Solana program, its tests and its TypeScript client |
| `scripts` | Program, asset, and local test scripts |
| `DECISIONS.md` | Choices made, and why |
| `DEPLOY.md` | How to go live, step by step |

## Run it locally

No accounts needed: without `DATABASE_URL` and `PINATA_JWT` the site uses an embedded database and a local IPFS folder.

```powershell
pnpm install
```

```powershell
pnpm web:dev
```

Tests:

```powershell
pnpm -r test
```

```powershell
pnpm program:test
```

## Keys

The server holds no private key and signs nothing. The Planck key is made in the browser from random bytes, shown once
as 24 words, and stored encrypted (Argon2id, AES-256-GCM). It is never derived from a wallet signature.
