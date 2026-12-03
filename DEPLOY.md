# Deploying Planck.fun

Do the steps in order. Steps marked **mainnet** spend real SOL. Step 5 cannot be undone.

Before you start: run `pnpm install` in the project folder. On Windows the program is built in WSL (Ubuntu).
If WSL is new on the machine, run this once:

```powershell
wsl -d Ubuntu-24.04 -u root -- bash /mnt/d/project/Planck.fun/scripts/setup-wsl.sh
```

## 1. Make a deployer wallet

Keep the file outside this folder. On Windows, make it inside WSL:

```powershell
wsl -d Ubuntu-24.04 -u root -- bash -lc "mkdir -p ~/.config/solana && ~/.local/share/solana/install/active_release/bin/solana-keygen new -o ~/.config/solana/planck-deployer.json"
```

Write down the recovery words it prints. Send about 3 SOL to the address it prints. The exact need is shown by the
deploy command before it does anything.

In the project's `.env` file (it is ignored by git) set:

```
DEPLOYER_KEYPAIR=~/.config/solana/planck-deployer.json
SOLANA_CLUSTER=devnet
```

The program's address comes from `target/deploy/hohlraum-keypair.json`. **Back this file up** to a safe place outside the
project (for example `E:\Library\Backups\Planck.fun`) before the first mainnet deploy. Without it you cannot deploy to
the same address from a clean copy.

## 2. Devnet first, then mainnet

```powershell
pnpm program:build
```

```powershell
pnpm program:test
```

Get devnet SOL from https://faucet.solana.com for the deployer address, then:

```powershell
pnpm program:deploy
```

It prints the program size, the rent, and your balance, then deploys and writes the program id into `.env` and
`Anchor.toml`. Test a deposit and a withdrawal on devnet.

**mainnet**: set `SOLANA_CLUSTER=mainnet-beta` in `.env`, then:

```powershell
pnpm program:deploy --yes-mainnet
```

## 3. Verify the build

```powershell
pnpm program:verify
```

This compares the program on chain with a clean build and prints the commands that let anyone else check it too.
It needs Docker and a public git repository for the last command.

## 4. Use it before you freeze it

Put a small amount into a Hohlraum on mainnet, withdraw it, and check that the rest moved to the next vault.
Have the program audited if you can. Once it is frozen, a bug can never be fixed.

## 5. Give up the upgrade key (cannot be undone)

Until this is done, whoever holds the deployer key can replace the program and take everything in it.
That key is ed25519, so the vaults are not yet safe from a quantum attacker.

```powershell
pnpm program:finalize --i-understand-this-is-irreversible
```

## 6. Vercel

1. Push this folder to a **private or public** GitHub repository. Check `git status` first: no `.env`, no keypair file.
2. In Vercel, import the repository. Set **Root Directory** to `apps/web`. Keep "Include files outside the root directory" on.
3. Set these variables. Nothing here is a private key.

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://planck.fun` |
| `RPC_URL` | Your Helius URL. Stays on the server. |
| `NEXT_PUBLIC_RPC_URL` | Leave empty. The site then uses its own `/api/rpc`, which hides the key. If you set it, use a key limited to your domain. |
| `NEXT_PUBLIC_HOHLRAUM_PROGRAM_ID` | Printed by the deploy command |
| `NEXT_PUBLIC_TREASURY` | Your treasury address (only needed if the fee is above 0) |
| `PLATFORM_FEE_SOL` | `0`, or the fee in SOL |
| `NEXT_PUBLIC_AUDITED` | `false` until there is an audit |
| `DATABASE_URL` | Postgres URL (Neon or Supabase, pooled) |
| `PINATA_JWT` | Pinata JWT that may pin files |
| `NEXT_PUBLIC_PINATA_GATEWAY` | Your Pinata gateway domain |
| `NEXT_PUBLIC_PUMP_ALT` | Optional, see DECISIONS.md entry 7 |

The fee and all `NEXT_PUBLIC_` values are fixed at build time. Redeploy after changing them.

## 7. Domain

In Vercel, add `planck.fun` under Domains. At your DNS provider set the records Vercel shows (usually an `A` record for
the bare domain and a `CNAME` for `www`). Wait until Vercel shows the domain as valid.

## 8. Database

Run once, with the production database. This is the only place the URL is needed on your machine:

```powershell
$env:DATABASE_URL = "<your url>"; pnpm db:migrate
```

## 9. Smoke test on the live site

- [ ] `/`, `/emit`, `/hohlraum`, `/measure`, `/annalen` load, on a phone too
- [ ] The banner "This program has not been audited." is visible on `/hohlraum`
- [ ] Create a Planck key, write down the words, pass the three-word check
- [ ] Register: one memo transaction appears on Solscan
- [ ] Emit a test coin with a small dev buy sealed in the Hohlraum. On pump.fun the creator is **your** wallet
- [ ] `/measure` with that mint: every line is ok
- [ ] Buy and sell a small amount on the coin page
- [ ] Withdraw SOL, then the token. The old vault is a tombstone, the new one holds the rest
- [ ] Lock and import the key again from the 24 words in a private window: the same `h1…` address appears
- [ ] Vercel logs show no errors
