# Planck.fun

A token launchpad with post-quantum provenance, for Solana (pump.fun), BNB Chain (Flap) and Robinhood Chain (Pons). Live at **https://www.planck.fun**.

![Home page](docs/screenshots/home.webp)

> **The Hohlraum program has not been audited.** Do not put more into it than you can afford to lose.

It does three things (on the site they are called **Launch**, **Vault** and **Verify**):

- **Emit.** Pick a chain, connect a wallet and create a coin. You are the creator, so the creator's share of the fees is
  yours. Claim it on the My coins page. On Solana the pair can be SOL, a tokenised stock or another token that pump.fun
  accepts. On BNB Chain it is BNB, on Robinhood Chain ETH.
  Each coin carries an SLH-DSA signature (FIPS 205, built only on SHA-256), made in the browser while you type.
- **Hohlraum.** A vault program on Solana. Funds leave only with a one-time WOTS signature that the chain checks.
  There is no ed25519 path, no admin, no pause and no fee.
- **Measure.** Check any coin in the browser, using only the chain and the coin's public files. For coins on BNB Chain and
  Robinhood Chain the site also says where the launch and its proof are, and the browser checks both.

## What it does not protect

- The coin itself, trading, and everything else in your wallet still rely on ed25519 (Solana) or secp256k1 (the others).
- The vault exists on Solana only.
- Until `pnpm program:finalize` is run, the upgrade key could replace the vault program.
- Whoever has your 24 words has your vaults. There is no recovery without them.
- A vault address signs once. The app guards this with the chain and with a journal in your browser. Do not use the same
  words in two browsers at the same moment to withdraw from the same vault.
- The launchpads (pump.fun, Flap, Pons), Uniswap, PancakeSwap, the RPC provider and the file storage are third parties.

## Screenshots

| Launch | Vault |
|---|---|
| ![Launch](docs/screenshots/emit.webp) | ![Vault](docs/screenshots/hohlraum.webp) |
| **Verify** | **How it works** |
| ![Verify](docs/screenshots/measure.webp) | ![How it works](docs/screenshots/annalen.webp) |

## Status

5 December 2026.

- The site is at https://www.planck.fun. `pnpm live:check` looks at it from outside and says what works.
- The vault program is on Solana mainnet at `EyQscuZ7F51wuLUSk1Ht64VfAqoF4YY1QqjRx3S1Go2U`. It has not been audited, and
  its upgrade key has not been given up.
- Launching, locking and withdrawing have been tested on a local copy of Solana. They have not been tried with real money
  on mainnet.
- Launching with another pair, and trading through Jupiter, have been tried up to the wallet's approval on mainnet data.
  No such transaction has been sent yet.
- BNB Chain and Robinhood Chain: launching, the first buy, buying, selling and verifying have been tested on copies of both
  chains. Nothing has been sent on the real chains yet. Selling on Flap was also tested after graduation.
- The artwork is made by `python apps/web/art/make.py` from the greyscale pictures in `apps/web/art`.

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

A board with made-up coins, to look at the site without any chain (run in `apps/web`):

```powershell
pnpm exec tsx e2e/local/seed.mts .tmp/demo
```

```powershell
$env:PLANCK_PGDATA='.tmp/demo/pg'; $env:PLANCK_IPFS_DIR='.tmp/demo/ipfs'; $env:PLANCK_DEMO='.tmp/demo/markets.json'; pnpm dev
```

`python e2e/local/demo-pics.py .tmp/demo/pics` before the first command gives the coins emoji pictures.

Tests:

```powershell
pnpm -r test
```

```powershell
pnpm program:test
```

Solana: the whole product in a real browser, on a local chain (no real money). It needs WSL and `SOLANA_RPC_URL`:

1. `scripts/local-chain-accounts.mts` lists the pump.fun accounts to copy, `scripts/local-chain.sh` starts the chain.
2. `scripts/local-flow.mts` runs every chain step without the site.
3. `apps/web/e2e/local/flow.mts` runs the site against it: create a key, register, emit, measure, deposit, withdraw,
   forward, break a withdrawal half way and finish it, and recover from the 24 words.
4. `apps/web/e2e/local/shots.mts` takes screenshots of every page, desktop and phone.

BNB Chain and Robinhood Chain, on copies of both chains (no real money). It needs `anvil` from Foundry:

1. `apps/web/e2e/local/evm.mts` runs every contract call with the code of the site.
2. `apps/web/e2e/local/evm-ui.mts` clicks through a launch, a purchase, a sale and the check in a real browser.

Each file starts with how to call it.

## The launch signature

| Chain | What is signed | Where the coin carries it |
|---|---|---|
| Solana | creator, mint, name, ticker, image | The launch names the metadata by its hash. The metadata holds the proof |
| BNB Chain | chain, Flap, creator, name, ticker, image | The first 24 bytes of the salt are a hash of the signature. The address comes from the salt |
| Robinhood Chain | chain, Pons, creator, name, ticker, image | The same hash is in the coin's website link, and the signed image is its logo |

## Keys

The server holds no private key and signs nothing. A launch uses a random signing key that the browser makes and keeps by
itself. The vault key (code name: Planck key) is made in the browser from random bytes, shown once as 24 words, and stored
encrypted (Argon2id, AES-256-GCM). Neither is derived from a wallet signature.
