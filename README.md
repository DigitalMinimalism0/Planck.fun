# Planck.fun

A token launchpad on pump.fun with post-quantum provenance. Live at **https://www.planck.fun**.

![Home page](docs/screenshots/home.webp)

> **The Hohlraum program has not been audited.** Do not put more into it than you can afford to lose.

It does three things (on the site they are called **Launch**, **Vault** and **Verify**):

- **Emit.** Create a coin on pump.fun from your own wallet. You are the creator, so pump.fun's creator fee goes to you.
  Each coin carries an SLH-DSA signature (FIPS 205, built only on SHA-256) in its metadata.
- **Hohlraum.** A vault program on Solana. Funds leave only with a one-time WOTS signature that the chain checks.
  There is no ed25519 path, no admin, no pause and no fee.
- **Measure.** Check any coin in the browser, using only Solana and the coin's public files.

## What it does not protect

- The coin itself, trading on pump.fun, and everything else in your wallet still rely on ed25519.
- Until `pnpm program:finalize` is run, the upgrade key could replace the vault program.
- Whoever has your 24 words has your vaults. There is no recovery without them.
- A vault address signs once. The app guards this with the chain and with a journal in your browser. Do not use the same
  words in two browsers at the same moment to withdraw from the same vault.
- Transfers on pump.fun, the RPC provider and the file storage are third parties.

## Screenshots

| Launch | Vault |
|---|---|
| ![Launch](docs/screenshots/emit.webp) | ![Vault](docs/screenshots/hohlraum.webp) |
| **Verify** | **How it works** |
| ![Verify](docs/screenshots/measure.webp) | ![How it works](docs/screenshots/annalen.webp) |

## Status

3 December 2026.

- The site is live.
- The vault program is on Solana mainnet at `Gw6x745AsjGqVZNej29oifea7tQ8AnNMj8gY1g2BxdXr`. It has not been audited, and
  its upgrade key has not been given up.
- Launching, locking and withdrawing have been tested on a local copy of Solana. They have not been tried with real money
  on mainnet.
- The reference images used to design the artwork belong to other people and are not on GitHub. `pnpm assets:gen` needs
  them, so it does not run from a clean copy. The finished artwork is included.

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

No accounts needed: without `DATABASE_URL` and a file store the site uses an embedded database and a local folder.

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

The whole product in a real browser, on a local chain (no real money). It needs WSL and `SOLANA_RPC_URL`:

1. `scripts/local-chain-accounts.mts` lists the pump.fun accounts to copy, `scripts/local-chain.sh` starts the chain.
2. `scripts/local-flow.mts` runs every chain step without the site.
3. `apps/web/e2e/local/flow.mts` runs the site against it: create a key, register, emit, measure, deposit, withdraw,
   forward, break a withdrawal half way and finish it, and recover from the 24 words.
4. `apps/web/e2e/local/shots.mts` takes screenshots of every page, desktop and phone.

Each file starts with how to call it.

## Keys

The server holds no private key and signs nothing. The quantum key (code name: Planck key) is made in the browser from random bytes, shown once
as 24 words, and stored encrypted (Argon2id, AES-256-GCM). It is never derived from a wallet signature.
